import importlib.machinery
import importlib.util
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
loader = importlib.machinery.SourceFileLoader("learn", str(HERE / "learn"))
spec = importlib.util.spec_from_loader("learn", loader)
learn = importlib.util.module_from_spec(spec)
loader.exec_module(learn)


def fields(**over):
    base = {
        "source": "ci-failure",
        "class": "tooling",
        "area": ["factory", "gate"],
        "escape": "the gate",
        "prevention": "check:factory/bin/test_gate.py",
        "status": "prevented",
        "refs": ["#110"],
    }
    base.update(over)
    return {k: v for k, v in base.items() if v is not None}


class NextNumberTest(unittest.TestCase):
    def test_counts_entries_of_other_job_worktrees(self):
        with tempfile.TemporaryDirectory() as tmp:
            main = Path(tmp)
            for checkout, name in ((main, "001-a.md"), (main / ".worktrees" / "job-a", "002-b.md"),
                                   (main / ".worktrees" / "job-b", "004-c.md")):
                folder = checkout / "factory" / "learning"
                folder.mkdir(parents=True)
                (folder / name).write_text("")
            self.assertEqual(learn.next_number(main / ".worktrees" / "job-a"), 5)
            self.assertEqual(learn.next_number(main), 5)


class ValidateTest(unittest.TestCase):
    def errors(self, **over):
        return learn.validate(fields(**over), "A lesson.")

    def test_valid_entry(self):
        self.assertEqual(self.errors(), [])
        self.assertEqual(self.errors(prevention="check:npm run lint"), [])
        self.assertEqual(self.errors(prevention="check:factory/bin/test_gate.py::PortTest"), [])
        self.assertEqual(self.errors(prevention="lesson", why_not_automated="Judgement.", status="open"), [])

    def test_bad_source(self):
        self.assertTrue(any("source" in e for e in self.errors(source="hunch")))

    def test_bad_class(self):
        self.assertTrue(any("class" in e for e in self.errors(**{"class": "typo"})))

    def test_lesson_without_why_not_automated(self):
        self.assertTrue(any("why_not_automated" in e for e in self.errors(prevention="lesson", status="open")))
        self.assertTrue(any("why_not_automated" in e
                            for e in self.errors(prevention="lesson", why_not_automated="", status="open")))

    def test_why_not_automated_only_with_lesson(self):
        self.assertTrue(any("why_not_automated" in e for e in self.errors(why_not_automated="x")))

    def test_prevented_needs_a_check(self):
        self.assertTrue(any("prevented" in e
                            for e in self.errors(prevention="lesson", why_not_automated="x")))
        self.assertTrue(any("prevented" in e for e in self.errors(prevention="template:factory/lessons.md")))

    def test_prevented_check_to_missing_path(self):
        self.assertTrue(any("not found" in e for e in self.errors(prevention="check:does/not/exist")))
        self.assertTrue(any("not found" in e for e in self.errors(prevention="check:../outside")))

    def test_prevented_check_to_missing_npm_script(self):
        self.assertTrue(any("not found" in e for e in self.errors(prevention="check:npm run no-such-script")))

    def test_open_may_name_a_planned_check(self):
        self.assertEqual(self.errors(prevention="check:does/not/exist", status="open"), [])

    def test_parse_rejects_unknown_keys_and_block_lists(self):
        _, _, errs = learn.parse("---\nsource: ci-failure\nextra: x\narea:\n  - a\n---\n# T\n")
        self.assertEqual(len(errs), 3)

    def test_parse_round_trips_format_entry(self):
        f = fields(refs=[])
        text = learn.format_entry(f, "A lesson.", "Body.")
        self.assertEqual(learn.parse(text), (f, "A lesson.", []))


class RecurrenceTest(unittest.TestCase):
    def entry(self, cls, prevention="lesson"):
        return {"class": cls, "prevention": prevention}

    def test_one_entry_is_not_flagged(self):
        self.assertEqual(learn.recurrence_flags([self.entry("ux")]), [])

    def test_two_without_a_check_are_flagged(self):
        self.assertEqual(learn.recurrence_flags([self.entry("ux"), self.entry("ux"), self.entry("race")]), ["ux"])

    def test_two_with_one_check_are_not_flagged(self):
        entries = [self.entry("ux"), self.entry("ux", "check:npm run lint"), self.entry("race")]
        self.assertEqual(learn.recurrence_flags(entries), [])

    def test_template_is_not_a_check(self):
        entries = [self.entry("ux"), self.entry("ux", "template:x.md")]
        self.assertEqual(learn.recurrence_flags(entries), ["ux"])


class LedgerTest(unittest.TestCase):
    def test_every_committed_entry_is_valid(self):
        entries, errors = learn.load()
        self.assertEqual(errors, [])
        self.assertTrue(entries)

    def test_lessons_md_equals_the_render(self):
        entries, _ = learn.load()
        self.assertEqual(learn.LESSONS.read_text(), learn.render(entries))

    def test_load_validates_check_targets_against_repo(self):
        with tempfile.TemporaryDirectory() as d:
            other, ledger = Path(d) / "other", Path(d) / "learning"
            (other / "x").mkdir(parents=True)
            (other / "x" / "only-here.txt").write_text("x\n")
            ledger.mkdir()
            text = learn.format_entry(fields(prevention="check:x/only-here.txt"), "A lesson.", "")
            (ledger / "001-a.md").write_text(text)
            self.assertEqual(learn.load(ledger, repo=other)[1], [])
            self.assertEqual(learn.load(ledger)[1],
                             ["001-a.md: prevented needs a check: target that exists; not found: x/only-here.txt"])


if __name__ == "__main__":
    unittest.main()
