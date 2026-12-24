#!/usr/bin/env python3
"""Run the REAL remote script of the deploy step «Build the exact tested Git revision on server» with git and docker replaced by recorders.

What it proves (CI speed pack #140, B): a matching image is reused, every mismatch builds, a failed build deploys nothing, the guards of the
step (clean checkout, rollback tag, archive hash) are still there. The server is not touched."""
import hashlib
import json
import os
import re
import stat
import subprocess
import sys
import tarfile
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
WORKFLOW = HERE.parent / "workflows" / "deploy.yml"
SHA = "a" * 40
SERVICE_MARK = "io.algolab.service"
STEP = "Build the exact tested Git revision on server"
SRCDIR = "repo-src"
SERVICE = "svc"
PROJECT = "algo-staging"


RELEASED_AT = "2026-11-01T10:00:00Z"


def step_script(**values):
    """The whole `run` of the step as GitHub starts it: the line with ssh and its arguments included, the ${{ … }} replaced by these values."""
    lines = WORKFLOW.read_text().splitlines()
    start = lines.index("      - name: " + STEP) + 1
    end = next((i for i in range(start, len(lines)) if lines[i].startswith("      - ")), len(lines))
    first = lines.index("        run: |", start, end) + 1
    text = "\n".join(line[10:] if line.startswith("          ") else line for line in lines[first:end]) + "\n"
    return re.sub(r"\$\{\{ *([^}]*?) *\}\}", lambda m: values[m.group(1)], text)


# What the real ssh does with a command: everything after the host is joined with spaces and READ AGAIN by the shell of the server. A test that hands the
# arguments over directly does not see a value of two words fall apart (24.12: `frontend frontend-uz` moved every argument after it, the deploy died).
FAKE_SSH = r"""#!/bin/bash
[ "$1" = -i ] && shift 2
echo "ssh $1" >> "$FAKE_STATE/calls.log"; shift
exec bash -c "$*"
"""

FAKE_DATE = """#!/bin/bash
echo "%s"
""" % RELEASED_AT

FAKE_GIT = r"""#!/bin/bash
echo "git $*" >> "$FAKE_STATE/calls.log"
case "$1" in
  status) [ -z "$FAKE_DIRTY" ] || echo " M file" ;;
  rev-parse) echo "$FAKE_SHA" ;;
  archive) cat "$FAKE_STATE/source.tar" ;;
  *) ;;
esac
"""

FAKE_DOCKER = r"""#!/bin/bash
echo "docker $*" >> "$FAKE_STATE/calls.log"
verb=""
for a in "$@"; do case "$a" in config) verb=config ;; build) verb=build ;; up) verb=up ;; esac; done
case "$1" in
  container)   # `docker container inspect --format ... NAME`: a container that does not exist (the first release of a service) answers with an error
    for n in $FAKE_NO_PREVIOUS; do [ "${@: -1}" = "$n" ] && { echo "Error: No such container: $n" >&2; exit 1; }; done
    echo "sha256:previousimage" ;;
  inspect) echo "sha256:previousimage" ;;
  image)
    case "$2" in
      tag) ;;
      ls) [ "$FAKE_IMAGE_LS_FAIL" = 1 ] && { echo "daemon down" >&2; exit 1; }; cat "$FAKE_STATE/ids.txt" ;;
      inspect) cat "$FAKE_STATE/images.json" ;;
    esac ;;
  compose)
    case "$verb" in
      config)
        [ "$FAKE_CONFIG_FAIL" = 1 ] && { echo "variable is not set" >&2; exit 1; }
        case " $* " in
          *" --services "*) python3 -c 'import json,sys; print("\n".join(json.load(open(sys.argv[1]))["services"]))' "$FAKE_STATE/config.json" ;;
          *) cat "$FAKE_STATE/config.json" ;;
        esac ;;
      build)
        [ "$FAKE_BUILD_FAIL" = 1 ] && { echo "build failed" >&2; exit 1; }
        for n in $FAKE_BUILD_FAIL_FOR; do [ "${@: -1}" = "$n" ] && { echo "build of $n failed" >&2; exit 1; }; done ;;
      up) ;;
    esac ;;
  exec) ;;
esac
exit 0
"""

FAKE_SHA256SUM = r"""#!/usr/bin/env python3
import hashlib, sys
for path in sys.argv[1:]:
    print(hashlib.sha256(open(path, "rb").read()).hexdigest() + "  " + path)
"""


class Server:
    """A temporary HOME with the repo checkout, the fake git/docker and the files they answer with."""

    def __init__(self, test):
        self.dir = tempfile.TemporaryDirectory()
        test.addCleanup(self.dir.cleanup)
        root = Path(self.dir.name)
        self.home, self.bin, self.state = root / "home", root / "bin", root / "state"
        for d in (self.home / "algo" / SRCDIR / ".github" / "scripts", self.bin, self.state):
            d.mkdir(parents=True)
        (self.home / "algo" / SRCDIR / ".github" / "scripts" / "release_image.py").symlink_to(HERE / "release_image.py")
        for name, text in (("git", FAKE_GIT), ("docker", FAKE_DOCKER), ("sha256sum", FAKE_SHA256SUM), ("ssh", FAKE_SSH), ("date", FAKE_DATE)):
            (self.bin / name).write_text(text)
            (self.bin / name).chmod(0o755)
        with tarfile.open(self.state / "source.tar", "w") as archive:
            data = root / "hello.txt"
            data.write_text("source")
            archive.add(data, arcname="hello.txt")
        self.archive_sha = hashlib.sha256((self.state / "source.tar").read_bytes()).hexdigest()
        self.build_section = {"context": "../../x", "dockerfile": "Dockerfile", "target": "production"}
        self.write_config()
        self.write_images([])

    def write_config(self, **build):
        section = dict(self.build_section, **build)
        (self.state / "config.json").write_text(json.dumps({"services": {SERVICE: {"build": section}}}))
        return section

    def write_services(self, names):
        """the compose file of the server describes these services (each with the same build section but its own ALGO_LANG)."""
        (self.state / "config.json").write_text(json.dumps({"services": {n: {"build": dict(self.build_section, args={"ALGO_LANG": n})} for n in names}}))

    def fingerprint(self, **build):
        sys.path.insert(0, str(HERE))
        import release_image
        return release_image.fingerprint({"services": {SERVICE: {"build": dict(self.build_section, **build)}}}, SERVICE)

    def write_images(self, images):
        (self.state / "ids.txt").write_text("\n".join(i["Id"] for i in images) + ("\n" if images else ""))
        (self.state / "images.json").write_text(json.dumps(images))

    def image(self, iid="sha256:stageimage", sha=SHA, archive=None, fp=None, service=SERVICE):
        labels = {"org.opencontainers.image.revision": sha, "io.algolab.source.archive.sha256": archive or self.archive_sha,
                  "io.algolab.build.fingerprint": fp or self.fingerprint(), SERVICE_MARK: service}
        return {"Id": iid, "Created": "2026-11-01T10:00:00Z", "Config": {"Labels": labels}}

    def run(self, services=(SERVICE,), **env):
        base = dict(os.environ, HOME=str(self.home), PATH=f"{self.bin}:{os.environ['PATH']}", FAKE_STATE=str(self.state), FAKE_SHA=SHA, SERVER_USER="algo", SERVER_HOST="server",
                    FAKE_DIRTY="", FAKE_IMAGE_LS_FAIL="0", FAKE_CONFIG_FAIL="0", FAKE_BUILD_FAIL="0", FAKE_BUILD_FAIL_FOR="", FAKE_NO_PREVIOUS="")
        base.update(env)
        outputs = {"srcdir": SRCDIR, "compose": "algo-infrastructure/compose/docker-compose.staging.yml", "project": PROJECT, "envfile": ".env.staging",
                   "containers": " ".join("algo-staging-" + n for n in services), "services": " ".join(services)}
        script = step_script(**{"steps.t.outputs." + k: v for k, v in outputs.items()},
                             **{"github.sha": SHA, "github.ref_name": "main", "github.run_id": "1", "github.run_attempt": "1"})
        (self.home / "algo" / ".env.staging").write_text("")
        return subprocess.run(["bash", "-e"], input=script, text=True, capture_output=True, env=base, timeout=60)

    def calls(self):
        return (self.state / "calls.log").read_text().splitlines() if (self.state / "calls.log").exists() else []

    def release_dir(self, service=SERVICE):
        (path,) = (self.home / "algo" / "releases").glob("git-%s-%s-1-1" % (service, SHA))
        return path

    def record(self, service=SERVICE):
        return json.loads((self.release_dir(service) / "release-record.json").read_text())

    def override(self):
        return json.loads((self.release_dir() / "source.compose.json").read_text())["services"][SERVICE]["build"]

    def deployed(self, first=SERVICE):
        return (self.release_dir(first) / "deployed-services.txt").read_text().split()


def compose_calls(calls, verb):
    return [c for c in calls if c.startswith("docker compose ") and re.search(rf" {verb}( |$)", c)]


class ReuseTests(unittest.TestCase):
    def test_a_matching_stage_image_is_tagged_and_started_without_a_build(self):
        s = Server(self)
        s.write_images([s.image()])
        done = s.run()
        self.assertEqual(done.returncode, 0, done.stderr)
        calls = s.calls()
        self.assertEqual(compose_calls(calls, "build"), [])
        (up,) = compose_calls(calls, "up")
        self.assertIn("--no-build", up)
        self.assertIn("reuse.compose.json", up)
        tag = f"algolab-reuse-{PROJECT}-{SERVICE}:{SHA[:12]}-{s.fingerprint()[:12]}"
        self.assertIn(f"docker image tag sha256:stageimage {tag}", calls)
        reuse = json.loads((s.release_dir() / "reuse.compose.json").read_text())
        self.assertEqual(reuse, {"services": {SERVICE: {"image": tag}}})
        self.assertEqual((s.record()["image_source"], s.record()["reused_image_id"]), ("reused", "sha256:stageimage"))
        self.assertIn("Образ переиспользован: sha256:stageimage", done.stdout)
        self.assertIn(SHA, done.stdout)

    def test_no_image_on_the_server_builds_as_before(self):
        s = Server(self)
        done = s.run()
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertEqual(len(compose_calls(s.calls(), "build")), 1)
        (up,) = compose_calls(s.calls(), "up")
        self.assertNotIn("reuse.compose.json", up)
        self.assertEqual(s.record()["image_source"], "built")
        self.assertIn("собираю", done.stdout)

    def assert_builds(self, s, **env):
        done = s.run(**env)
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertEqual(len(compose_calls(s.calls(), "build")), 1, s.calls())
        self.assertFalse([c for c in s.calls() if c.startswith("docker image tag sha256:stageimage")])
        self.assertNotIn("reuse.compose.json", compose_calls(s.calls(), "up")[0])

    def test_an_image_of_another_revision_is_built_over(self):
        s = Server(self)
        s.write_images([s.image(sha="b" * 40)])
        self.assert_builds(s)

    def test_another_build_configuration_is_built_over(self):
        s = Server(self)
        s.write_images([s.image(fp=s.fingerprint(args={"NEXT_PUBLIC_AUTH_API_URL": "https://stage.example"}))])
        self.assert_builds(s)

    def test_another_source_archive_is_built_over(self):
        s = Server(self)
        s.write_images([s.image(archive="d" * 64)])
        self.assert_builds(s)

    def test_another_service_is_built_over(self):
        s = Server(self)
        s.write_images([s.image(service="other")])
        self.assert_builds(s)

    def test_docker_failing_to_list_images_builds(self):
        s = Server(self)
        s.write_images([s.image()])
        self.assert_builds(s, FAKE_IMAGE_LS_FAIL="1")

    def test_a_config_that_cannot_be_read_builds_and_labels_nothing_false(self):
        s = Server(self)
        s.write_images([s.image()])
        self.assert_builds(s, FAKE_CONFIG_FAIL="1")
        self.assertEqual(s.override()["labels"]["io.algolab.build.fingerprint"], "")

    def test_the_build_labels_carry_the_identity_a_later_reuse_needs(self):
        s = Server(self)
        self.assertEqual(s.run().returncode, 0)
        labels = s.override()["labels"]
        self.assertEqual(labels["org.opencontainers.image.revision"], SHA)
        self.assertEqual(labels["io.algolab.source.archive.sha256"], s.archive_sha)
        self.assertEqual(labels["io.algolab.build.fingerprint"], s.fingerprint())
        self.assertEqual(labels[SERVICE_MARK], SERVICE)
        self.assertEqual(s.record()["build_fingerprint"], s.fingerprint())

    def test_a_failed_build_deploys_nothing(self):
        s = Server(self)
        done = s.run(FAKE_BUILD_FAIL="1")
        self.assertNotEqual(done.returncode, 0)
        self.assertEqual(compose_calls(s.calls(), "up"), [])
        self.assertFalse([c for c in s.calls() if "nginx" in c])

    def test_the_old_guards_of_the_step_are_still_there(self):
        s = Server(self)
        dirty = s.run(FAKE_DIRTY="1")
        self.assertNotEqual(dirty.returncode, 0)
        self.assertIn("modified server checkout", dirty.stderr)
        self.assertEqual(compose_calls(s.calls(), "up"), [])
        s2 = Server(self)
        wrong = s2.run(FAKE_SHA="c" * 40)                  # the checkout is not at the tested revision
        self.assertNotEqual(wrong.returncode, 0)
        self.assertEqual(compose_calls(s2.calls(), "up"), [])
        s3 = Server(self)
        s3.write_images([s3.image()])
        self.assertEqual(s3.run().returncode, 0)
        self.assertIn("docker image tag sha256:previousimage algolab-rollback-" + PROJECT + "-" + SERVICE + ":" + SHA[:12] + "-1-1", s3.calls())
        self.assertIn("docker exec algo-staging-nginx nginx -t", s3.calls())

    def test_the_up_always_runs_without_a_build_and_without_dependencies(self):
        for images in ([], "match"):
            s = Server(self)
            if images:
                s.write_images([s.image()])
            self.assertEqual(s.run().returncode, 0)
            (up,) = compose_calls(s.calls(), "up")
            self.assertIn("up -d --no-build --no-deps " + SERVICE, up)


UZ = "frontend-uz"
FRONT = "frontend"


class TwoContainers(unittest.TestCase):
    """UZ-INFRA: stage has `frontend` and `frontend-uz`; the script builds BOTH first, then starts both; the first release of a service has no previous container."""

    def two(self, **env):
        s = Server(self)
        s.write_services([FRONT, UZ])
        return s, s.run(services=(FRONT, UZ), **env)

    def test_both_images_are_built_before_either_is_started_and_each_service_has_its_own_record(self):
        s, done = self.two()
        self.assertEqual(done.returncode, 0, done.stderr)
        calls = s.calls()
        builds = [i for i, c in enumerate(calls) if c.startswith("docker compose ") and re.search(r" build( |$)", c)]
        ups = [i for i, c in enumerate(calls) if c.startswith("docker compose ") and re.search(r" up( |$)", c)]
        self.assertEqual((len(builds), len(ups)), (2, 2))
        self.assertLess(max(builds), min(ups))                                                   # every build is done before the first start
        self.assertTrue(calls[builds[0]].endswith(" build " + FRONT) and calls[builds[1]].endswith(" build " + UZ), calls[builds[0]])
        self.assertTrue(calls[ups[0]].endswith(" --no-deps " + FRONT) and calls[ups[1]].endswith(" --no-deps " + UZ))
        for service in (FRONT, UZ):
            rec = s.record(service)
            self.assertEqual((rec["service"], rec["source_sha"], rec["image_source"]), (service, SHA, "built"))
            self.assertEqual(rec["rollback_tag"], "algolab-rollback-%s-%s:%s-1-1" % (PROJECT, service, SHA[:12]))
            labels = json.loads((s.release_dir(service) / "source.compose.json").read_text())["services"][service]["build"]["labels"]
            self.assertEqual(labels[SERVICE_MARK], service)
        self.assertNotEqual(s.record(FRONT)["build_fingerprint"], s.record(UZ)["build_fingerprint"])    # the build argument ALGO_LANG is part of the fingerprint
        self.assertEqual(len([c for c in calls if c == "docker exec algo-staging-nginx nginx -t"]), 1)
        self.assertEqual(s.deployed(FRONT), [FRONT, UZ])
        s.record(FRONT)

    def test_a_failed_build_of_the_second_service_starts_nothing(self):
        s, done = self.two(FAKE_BUILD_FAIL_FOR=UZ)
        self.assertNotEqual(done.returncode, 0)
        self.assertEqual(compose_calls(s.calls(), "up"), [])                                     # not even the Russian screens
        self.assertFalse([c for c in s.calls() if "nginx" in c])
        self.assertEqual(len(compose_calls(s.calls(), "build")), 2)

    def test_a_failed_build_of_the_first_service_does_not_even_try_the_second(self):
        s, done = self.two(FAKE_BUILD_FAIL_FOR=FRONT)
        self.assertNotEqual(done.returncode, 0)
        self.assertEqual(compose_calls(s.calls(), "up"), [])
        self.assertEqual(len(compose_calls(s.calls(), "build")), 1)

    def test_the_first_release_has_no_previous_image_no_rollback_label_and_a_null_in_the_record(self):
        s, done = self.two(FAKE_NO_PREVIOUS="algo-staging-" + UZ)
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertIn("Прежнего образа у algo-staging-%s нет" % UZ, done.stdout)
        rec = s.record(UZ)
        self.assertEqual((rec["previous_image_id"], rec["rollback_tag"]), (None, None))
        self.assertFalse([c for c in s.calls() if c.startswith("docker image tag") and "rollback-%s-%s" % (PROJECT, UZ) in c])
        old = s.record(FRONT)                                                                    # the Russian one still has its rollback label
        self.assertEqual((old["previous_image_id"], old["rollback_tag"]), ("sha256:previousimage", "algolab-rollback-%s-%s:%s-1-1" % (PROJECT, FRONT, SHA[:12])))
        self.assertIn("docker image tag sha256:previousimage algolab-rollback-%s-%s:%s-1-1" % (PROJECT, FRONT, SHA[:12]), s.calls())

    def test_a_compose_file_that_does_not_know_the_uzbek_service_still_releases_the_russian_one_and_says_so(self):
        s = Server(self)
        s.write_services([FRONT])
        done = s.run(services=(FRONT, UZ))
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertIn("Сервис %s не описан" % UZ, done.stdout)
        (up,) = compose_calls(s.calls(), "up")
        self.assertTrue(up.endswith(" --no-deps " + FRONT))
        self.assertEqual(len(compose_calls(s.calls(), "build")), 1)
        self.assertEqual(s.deployed(FRONT), [FRONT])
        self.assertFalse((s.home / "algo" / "releases" / ("git-%s-%s-1-1" % (UZ, SHA))).exists())

    def test_the_first_service_is_never_skipped_even_if_the_file_does_not_list_it(self):
        s = Server(self)
        s.write_services([UZ])
        done = s.run(services=(FRONT, UZ))
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertEqual(s.deployed(FRONT), [FRONT, UZ])                                               # the required service is not decided by the list: its build speaks for itself

    def test_main_deploys_the_russian_service_alone(self):
        s = Server(self)
        s.write_services([FRONT, UZ])
        done = s.run(services=(FRONT,))
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertEqual([c.split()[-1] for c in compose_calls(s.calls(), "up")], [FRONT])
        self.assertEqual(s.deployed(FRONT), [FRONT])

    def test_an_unreadable_service_list_skips_nothing(self):
        s, done = self.two(FAKE_CONFIG_FAIL="1")
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertEqual(s.deployed(FRONT), [FRONT, UZ])


if __name__ == "__main__":
    unittest.main()
