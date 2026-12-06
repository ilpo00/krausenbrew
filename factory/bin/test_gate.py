import importlib.machinery
import importlib.util
import os
import socket
import tempfile
import unittest
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve().parent
loader = importlib.machinery.SourceFileLoader("gate", str(HERE / "gate"))
spec = importlib.util.spec_from_loader("gate", loader)
gate = importlib.util.module_from_spec(spec)
loader.exec_module(gate)


class GateTest(unittest.TestCase):
    def test_free_port_is_bindable_and_distinct_while_held(self):
        first = gate.free_port()
        self.assertTrue(1 <= first <= 65535)
        with socket.socket() as held:
            held.bind(("127.0.0.1", first))
            self.assertNotEqual(gate.free_port(), first)

    def test_set_port_in_use_exits(self):
        with socket.socket() as held:
            held.bind(("127.0.0.1", 0))
            held.listen()
            port = held.getsockname()[1]
            with mock.patch.dict(os.environ, {"PORT": str(port)}), \
                    mock.patch.object(gate.subprocess, "run") as run:
                with self.assertRaises(SystemExit) as ctx:
                    gate.choose_port()
            self.assertEqual(ctx.exception.code, 2)
            run.assert_not_called()

    def test_invalid_port_exits(self):
        for bad in ("abc", "0", "70000"):
            with mock.patch.dict(os.environ, {"PORT": bad}):
                with self.assertRaises(SystemExit):
                    gate.choose_port()

    def test_run_checks_passes_port(self):
        with tempfile.TemporaryDirectory() as d:
            stub = Path(d) / "checks.sh"
            stub.write_text('echo "got $PORT"\n')
            with mock.patch.object(gate, "CHECKS", stub):
                code, log, _ = gate.run_checks(d, 4321)
        self.assertEqual(code, 0)
        self.assertEqual(log.splitlines()[0], "Port 4321 (PORT passed to checks.sh)")
        self.assertIn("got 4321", log)


if __name__ == "__main__":
    unittest.main()
