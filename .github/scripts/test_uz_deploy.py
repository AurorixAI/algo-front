#!/usr/bin/env python3
"""UZ-INFRA (П1-И): the pieces of the deploy that know the second (Uzbek) container of the screens. Real steps of deploy.yml are executed with
ssh / docker / curl replaced; the remote build script itself is covered by test_release_script.py (class TwoContainers)."""
import http.server
import json
import os
import re
import subprocess
import tempfile
import threading
import unittest
from pathlib import Path

from test_deploy_workflow_guards import SOURCE_SHA, WORKFLOW, step_run

ROOT = Path(__file__).resolve().parents[2]
TEXT = WORKFLOW.read_text()
RU, UZ = "algo-preview-frontend", "algo-preview-frontend-uz"


def job(name):
    m = re.search(rf"^  {re.escape(name)}:\n(.*?)(?=^  [A-Za-z0-9_-]+:\n|\Z)", TEXT, re.S | re.M)
    return m.group(1)


def fill(script, **values):
    """GitHub expressions of a step -> the given values (everything not named becomes the source sha)."""
    def one(m):
        return values.get(m.group(1).strip(), SOURCE_SHA)
    return re.sub(r"\$\{\{(.*?)\}\}", one, script)


class Wiring(unittest.TestCase):
    def test_the_build_job_runs_the_dictionary_guard_and_the_uzbek_build_after_the_russian_one(self):
        build = job("build")
        order = [build.index(x) for x in ("- name: Build\n", "- name: Страж словаря", "- name: Узбекская сборка", "- name: Install pinned browser QA tools")]
        self.assertEqual(order, sorted(order))
        self.assertIn("run: npm run i18n:check", build)
        uz = build[build.index("- name: Узбекская сборка"):build.index("- name: Install pinned browser QA tools")]
        for line in ("ALGO_LANG: uz", "NEXT_PUBLIC_ALGO_LANG: uz", "NEXT_DIST_DIR: .next-uz", "run: npm run build"):
            self.assertIn(line, uz)
        self.assertNotIn("UZ_STRICT", uz)                                                    # untranslated sections are warnings, not errors

    def test_the_number_and_names_of_the_test_jobs_are_unchanged(self):
        self.assertEqual(re.findall(r"^  ([a-z-]+):\n", TEXT[TEXT.index("\njobs:\n"):], re.M), ["gate", "guards", "build", "display", "tests-ok", "deploy"])
        self.assertIn("--expect-tests 7", job("gate"))

    def test_develop_deploys_both_services_and_main_only_the_russian_one(self):
        deploy = job("deploy")
        resolve = deploy[deploy.index("- name: Resolve target environment"):deploy.index("- name: Build the exact tested")]
        dev, main = resolve.split("          else\n")
        self.assertIn('echo "services=$COMPOSE_SERVICE frontend-uz"', dev)
        self.assertIn('echo "containers=$PREVIEW_CONTAINER $PREVIEW_CONTAINER_UZ"', dev)
        self.assertIn('echo "services=$COMPOSE_SERVICE"', main)
        self.assertIn('echo "containers=$PROD_CONTAINER"', main)
        self.assertNotIn("frontend-uz", main)
        self.assertIn("PREVIEW_CONTAINER_UZ: algo-preview-frontend-uz", TEXT)

    def test_everything_after_the_start_works_on_the_services_that_went_out(self):
        for name in ("Verify container is healthy", "Verify deployed revision"):
            self.assertIn("${{ steps.d.outputs.containers }}", step_run(name), name)
        for name in ("Export deployed release manifest (Uzbek screens)", "Verify the language of the screens (stage)"):
            self.assertIn("steps.d.outputs.uz == 'true'", TEXT[TEXT.index("- name: " + name):TEXT.index("- name: " + name) + 200])
        self.assertIn("github.ref_name == 'develop'", TEXT[TEXT.index("- name: Verify the language of the screens (stage)"):])

    def test_the_second_start_waits_for_every_build(self):
        deploy = job("deploy")
        phase1, phase2 = deploy.index("# Phase 1"), deploy.index("# Phase 2")
        self.assertLess(deploy.index('build "$service"'), phase2)
        self.assertGreater(deploy.index("up -d --no-build --no-deps"), phase2)
        self.assertLess(phase1, phase2)

    def test_the_version_route_reports_the_language(self):
        route = (ROOT / "src" / "app" / "api" / "version" / "route.ts").read_text()
        self.assertIn('lang: process.env.NEXT_PUBLIC_ALGO_LANG === "uz" ? "uz" : "ru",', route)
        for field in ("service:", "app_version:", "release_sha:", "release_ref:", "released_at:"):
            self.assertIn(field, route)
        self.assertIn('"Cache-Control": "no-store, max-age=0"', route)


class Which(unittest.TestCase):
    def run_step(self, listed, **env):
        with tempfile.TemporaryDirectory() as d:
            out = Path(d) / "out"
            out.write_text("")
            bin_ = Path(d) / "bin"
            bin_.mkdir()
            (bin_ / "ssh").write_text('#!/bin/bash\necho "$FAKE_LIST"\n')
            (bin_ / "ssh").chmod(0o755)
            script = fill(step_run("Which services were deployed"), **{"steps.t.outputs.container": RU, "steps.t.outputs.container_uz": UZ})
            r = subprocess.run(["bash", "-e"], input=script, text=True, capture_output=True, timeout=20,
                               env=dict(os.environ, PATH="%s:%s" % (bin_, os.environ["PATH"]), GITHUB_OUTPUT=str(out), FAKE_LIST=listed, COMPOSE_SERVICE="frontend",
                                        SERVER_USER="algo", SERVER_HOST="h", HOME=d, **env))
            return r, dict(l.split("=", 1) for l in out.read_text().splitlines())

    def test_both_services(self):
        r, o = self.run_step("frontend frontend-uz")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(o, {"containers": RU + " " + UZ, "uz": "true"})

    def test_the_russian_one_alone_leaves_the_uzbek_checks_off(self):
        r, o = self.run_step("frontend")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(o, {"containers": RU, "uz": "false"})

    def test_an_unknown_name_in_the_list_stops_the_run(self):
        r, _ = self.run_step("frontend evil")
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("unexpected service", r.stderr)


STUB = r'''
docker() {
  last="${@: -1}"
  if [ "$1" = image ]; then
    printf '%s\n' "$TEST_IMAGE_REVISION"
  elif [ "$1" = inspect ]; then
    case "$*" in
      *'.State.Health'*) [ "$last" = "$TEST_BAD" ] && printf 'starting\n' || printf 'healthy\n' ;;
      *'.State.Running'*) [ "$last" = "$TEST_STOPPED" ] && printf 'false\n' || printf 'true\n' ;;
      *'.Config.Env'*) printf '%s\n' "RELEASE_SHA=$TEST_SOURCE_SHA" ;;
      *'.Image'*) printf '%s\n' 'sha256:synthetic' ;;
      *) return 88 ;;
    esac
  elif [ "$1" = logs ]; then echo "logs of $last"
  else return 88; fi
}
sleep() { :; }
'''


def remote(name):
    run = step_run(name)
    body = run.split('"$SERVER_USER@$SERVER_HOST" "', 1)[1].rsplit('\n"', 1)[0]
    body = body.replace('\\"', '"').replace('\\$', '$')
    return fill(body, **{"steps.d.outputs.containers": RU + " " + UZ})


def execute(script, **env):
    base = dict(os.environ, TEST_SOURCE_SHA=SOURCE_SHA, TEST_IMAGE_REVISION=SOURCE_SHA, TEST_BAD="", TEST_STOPPED="")
    base.update(env)
    return subprocess.run(["bash"], input=STUB + script, text=True, capture_output=True, env=base, timeout=20)


class BothContainersAreChecked(unittest.TestCase):
    def test_both_healthy(self):
        r = execute(remote("Verify container is healthy"))
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn(RU + " is healthy", r.stdout)
        self.assertIn(UZ + " is healthy", r.stdout)

    def test_the_uzbek_one_that_never_becomes_healthy_fails_the_release_and_is_named(self):
        r = execute(remote("Verify container is healthy"), TEST_BAD=UZ)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn(UZ + " did not become healthy in time", r.stderr)

    def test_the_uzbek_one_that_is_not_running_fails_the_release(self):
        r = execute(remote("Verify container is healthy"), TEST_STOPPED=UZ)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn(UZ + " is not running", r.stderr)

    def test_both_run_the_tested_revision(self):
        r = execute(remote("Verify deployed revision"))
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn(UZ + " runs verified image", r.stdout)

    def test_a_wrong_revision_of_either_fails(self):
        r = execute(remote("Verify deployed revision"), TEST_SOURCE_SHA="b" * 40)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("container " + RU + " reports " + "b" * 40, r.stderr)
        r = execute(remote("Verify deployed revision"), TEST_IMAGE_REVISION="c" * 40)
        self.assertNotEqual(r.returncode, 0)


class Language(http.server.BaseHTTPRequestHandler):
    state = {}

    def do_GET(self):
        st = self.state
        cookie = self.headers.get("Cookie", "")
        lang = "uz" if "algo_lang=uz" in cookie else "ru"
        if st.get("ignore_cookie"):
            lang = "ru"
        if st.get("uz_sha") and lang == "uz":
            sha = st["uz_sha"]
        else:
            sha = SOURCE_SHA
        body = json.dumps({"lang": lang, "release_sha": sha}).encode()
        self.send_response(st.get("code", 200))
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *a):
        pass


class VerifyLanguage(unittest.TestCase):
    def run_step(self, site=None, **state):
        Language.state = state
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Language)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            env = dict(os.environ, SITE=site or "http://127.0.0.1:%d" % server.server_address[1], EXPECTED_SHA=SOURCE_SHA, NO_PROXY="*", no_proxy="*")
            return subprocess.run(["bash", "-e"], input="sleep() { :; }\n" + step_run("Verify the language of the screens (stage)"), encoding="utf-8", errors="replace",
                                  capture_output=True, env=env, timeout=30)
        finally:
            server.shutdown()
            server.server_close()

    def test_russian_without_the_cookie_uzbek_with_it_and_the_same_revision_pass(self):
        r = self.run_step()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("без куки ru, с algo_lang=uz uz", r.stdout)

    def test_a_site_that_ignores_the_cookie_fails(self):
        r = self.run_step(ignore_cookie=True)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("с algo_lang=uz «ru " + SOURCE_SHA + "»", r.stderr)

    def test_the_uzbek_container_on_another_revision_fails(self):
        r = self.run_step(uz_sha="d" * 40)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("uz " + "d" * 40, r.stderr)

    def test_an_unreachable_site_ends_with_a_message(self):
        r = self.run_step(site="http://127.0.0.1:1")
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("нет ответа", r.stderr)

    def test_every_call_has_a_time_limit(self):
        for line in step_run("Verify the language of the screens (stage)").splitlines():
            if "curl " in line:
                self.assertIn("--max-time", line)


if __name__ == "__main__":
    unittest.main()
