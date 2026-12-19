#!/usr/bin/env python3
"""Static guards of the CI speed pack (#140): the pieces of deploy.yml that make «skip the tests» and «reuse the image» safe stay wired together.
Text checks only (no YAML library on the runner)."""
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
WORKFLOW = (ROOT / ".github" / "workflows" / "deploy.yml").read_text()
TEST_JOB = "build"                     # the job that runs the checks
SHARDS = 0                             # 0 = a single job without a matrix
DISPLAY_SHARDS = 6                     # the display tests run beside `build`, in their own matrix (scripts/display-ci.cjs --shard i/N)


def job(name):
    """The text of one top-level job."""
    m = re.search(rf"^  {re.escape(name)}:\n(.*?)(?=^  [A-Za-z0-9_-]+:\n|\Z)", WORKFLOW, re.S | re.M)
    assert m, f"job {name} not found"
    return m.group(1)


def run_lines(text):
    """Lines of the shell blocks (``run: |``) only."""
    out, inside, indent = [], False, 0
    for line in text.splitlines():
        stripped = line.strip()
        if inside:
            if stripped and len(line) - len(line.lstrip()) <= indent:
                inside = False
            else:
                out.append(line)
                continue
        m = re.match(r"^(\s*)(- )?run: [|>]", line)
        if m:
            inside, indent = True, len(m.group(1)) + (2 if m.group(2) else 0)
        elif re.match(r"^\s*(- )?run: ", line):
            out.append(line)
    return out


class GateWiring(unittest.TestCase):
    def test_the_gate_reads_the_runs_and_nothing_more(self):
        gate = job("gate")
        self.assertRegex(gate, r"actions: read")
        self.assertRegex(gate, r"contents: read")
        self.assertIn("ci_gate.py gate", gate)
        self.assertIn("--ref-name \"${{ github.ref_name }}\"", gate)
        self.assertIn("--sha \"${{ github.sha }}\"", gate)
        self.assertRegex(gate, r"outputs:\n\s+skip_tests: \$\{\{ steps\.g\.outputs\.skip_tests \}\}")

    def test_the_gate_expects_as_many_test_jobs_as_the_workflow_has(self):
        expected = (SHARDS or 1) + DISPLAY_SHARDS
        self.assertIn(f"--expect-tests {expected}", job("gate"))
        if SHARDS:
            matrix = re.search(r"shard: \[([0-9, ]+)\]", job(TEST_JOB)).group(1)
            self.assertEqual([int(x) for x in matrix.split(",")], list(range(1, SHARDS + 1)))
            self.assertIn(f"/{SHARDS})", job(TEST_JOB))                                   # the job name
            self.assertIn(f"ci_shard.py --check {SHARDS}", job(TEST_JOB))
            self.assertIn(f"ci_shard.py ${{{{ matrix.shard }}}} {SHARDS}", job(TEST_JOB))

    def test_the_display_tests_run_in_a_matrix_the_gate_counts(self):
        text = job("display")
        matrix = [int(x) for x in re.search(r"shard: \[([0-9, ]+)\]", text).group(1).split(",")]
        self.assertEqual(matrix, list(range(1, DISPLAY_SHARDS + 1)))
        self.assertIn(f"name: display (shard ${{{{ matrix.shard }}}}/{DISPLAY_SHARDS})", text)
        self.assertIn(f"display-ci.cjs --shard ${{{{ matrix.shard }}}}/{DISPLAY_SHARDS}", text)
        self.assertIn("fail-fast: false", text)
        self.assertNotIn("display-ci.cjs", job(TEST_JOB))                                  # not run twice
        pattern = re.search(r"--test-jobs '([^']+)'", job("gate")).group(1)
        names = [TEST_JOB, *(f"display (shard {i}/{DISPLAY_SHARDS})" for i in matrix)]
        self.assertTrue(all(re.fullmatch(pattern.strip("^$"), n) for n in names), pattern)
        self.assertFalse(re.search(pattern, "display (shard 7/6)") or re.search(pattern, "deploy guards"))

    def test_the_verdict_needs_both_the_build_and_the_display_tests(self):
        ok = job("tests-ok")
        self.assertIn('--build "${{ needs.build.result }}"', ok)
        self.assertIn('--display "${{ needs.display.result }}"', ok)
        self.assertNotIn("--tests", ok, "the two results go to the verdict apart: it refuses a pair that did not end the same way (spec 89 п.9)")

    def test_the_tests_are_skipped_only_on_the_word_of_the_gate_and_run_when_it_is_silent(self):
        for name in (TEST_JOB, "display"):
            self._skipped_only_by_the_gate(job(name))

    def _skipped_only_by_the_gate(self, text):
        self.assertRegex(text, r"needs: gate")
        condition = re.search(r"^    if: (.*)$", text, re.M).group(1)
        self.assertIn("needs.gate.outputs.skip_tests != 'true'", condition)
        self.assertIn("!cancelled()", condition)                                           # a failed gate still lets them run

    def test_the_deploy_waits_for_the_verdict_which_knows_the_gate(self):
        ok = job("tests-ok")
        self.assertRegex(ok, rf"needs: \[gate, guards, {TEST_JOB}, display\]")
        self.assertRegex(ok, r"if: \$\{\{ always\(\) \}\}")
        self.assertIn("ci_gate.py verdict", ok)
        for part in ("needs.gate.result", "needs.gate.outputs.skip_tests", f"needs.{TEST_JOB}.result", "needs.display.result", "needs.guards.result"):
            self.assertIn(part, ok)
        self.assertRegex(job("deploy"), r"needs: tests-ok")

    def test_the_deploy_guard_tests_run_in_their_own_job_whatever_the_gate_says(self):
        guards = job("guards")
        self.assertNotIn("needs:", guards)
        self.assertNotIn("if:", guards)
        self.assertIn("test_*.py", guards)

    def test_text_from_the_api_never_reaches_a_shell_line(self):
        """The reason holds branch names and states from the API: it goes through env, never into a script."""
        for name in ("gate", "tests-ok", "deploy"):
            for line in run_lines(job(name)):
                self.assertNotIn("gate.outputs.reason", line)

    def test_the_deploy_still_runs_only_for_main_and_develop(self):
        deploy = job("deploy")
        self.assertIn("(github.ref_name == 'main' || github.ref_name == 'develop')", deploy)
        # 01.11: the test jobs can be SKIPPED by the gate; a job downstream of a skipped one is skipped too unless its condition calls a
        # status function - the first prod skip deployed nothing. The deploy states !cancelled() and the verdict of tests-ok explicitly.
        self.assertIn("!cancelled()", deploy)
        self.assertIn("needs.tests-ok.result == 'success'", deploy)


class ReuseWiring(unittest.TestCase):
    def test_the_build_step_decides_between_reuse_and_build_before_up(self):
        deploy = job("deploy")
        find = deploy.index('"$release_tool" find')
        build = deploy.index('build "$service"')
        up = deploy.index("up -d --no-build --no-deps")
        self.assertLess(find, build)
        self.assertLess(build, up)
        self.assertIn('--archive "$archive_sha"', deploy)
        self.assertIn('--sha "$sha"', deploy)

    def test_the_labels_that_a_later_reuse_needs_are_written_at_every_build(self):
        for label in ("org.opencontainers.image.revision", "io.algolab.source.archive.sha256", "io.algolab.build.fingerprint", "io.algolab.service"):
            self.assertIn(f'"{label}"', job("deploy"))

    def test_the_guards_after_the_start_are_untouched(self):
        deploy = job("deploy")
        for step in ("Verify container is healthy", "Verify deployed revision", "Export deployed release manifest",
                     "Include source archive and rollback identity", "Verify site responds"):
            self.assertIn(f"- name: {step}", deploy)
        self.assertIn("rollback_tag=", deploy)
        self.assertIn("git merge-base --is-ancestor", deploy)
        self.assertIn("Refusing deployment from a modified server checkout", deploy)


if __name__ == "__main__":
    unittest.main()
