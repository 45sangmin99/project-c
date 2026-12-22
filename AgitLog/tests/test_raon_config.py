"""Check the presentation configuration offline without logging its value."""
import json
import runpy
from pathlib import Path
import unittest


ROOT = Path(__file__).resolve().parents[1]


class PresentationConfig(unittest.TestCase):
    def test_embedded_raon_key(self):
        html = (ROOT / "AgitLog.html").read_text(encoding="utf-8")
        marker = 'id="raon-key">'
        self.assertEqual(html.count(marker), 1, "Expected one RAON configuration")
        value = json.loads(html.split(marker, 1)[1].split("</script>", 1)[0])
        self.assertTrue(isinstance(value, str) and bool(value.strip()))
        settings = runpy.run_path(str(ROOT / "server/raon.py"))["settings"]
        self.assertTrue(settings().get("RAON_API_KEY") == value, "RAON config mismatch")


if __name__ == "__main__":
    unittest.main()
