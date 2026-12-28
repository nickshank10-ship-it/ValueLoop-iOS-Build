"""Synthetic manifest fixtures only; not evidence of any SDK's actual behavior."""
import pathlib
import plistlib
import runpy
import tempfile
import unittest

scan = runpy.run_path(str(pathlib.Path(__file__).with_name("inspect-privacy-manifests.py")))["scan"]


class ManifestInspectorTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.app = pathlib.Path(self.tmp.name) / "Fixture.app"
        self.app.mkdir()

    def write(self, relative, data):
        path = self.app / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(plistlib.dumps(data))

    def test_declarations_preserved_and_absence_distinct_from_false(self):
        self.write("PrivacyInfo.xcprivacy", {"NSPrivacyTracking": False})
        self.write("MockSDK.bundle/PrivacyInfo.xcprivacy", {
            "NSPrivacyTrackingDomains": [],
            "NSPrivacyCollectedDataTypes": [{
                "NSPrivacyCollectedDataType": "NSPrivacyCollectedDataTypeDeviceID",
                "NSPrivacyCollectedDataTypeLinked": True,
                "NSPrivacyCollectedDataTypeTracking": False,
                "NSPrivacyCollectedDataTypePurposes": ["NSPrivacyCollectedDataTypePurposeAppFunctionality"],
            }],
            "NSPrivacyAccessedAPITypes": [{
                "NSPrivacyAccessedAPIType": "NSPrivacyAccessedAPICategoryUserDefaults",
                "NSPrivacyAccessedAPITypeReasons": ["CA92.1"],
            }],
        })
        rows = {row["manifest"]: row for row in scan(self.app)}
        self.assertIs(rows["PrivacyInfo.xcprivacy"]["tracking"], False)
        self.assertIsNone(rows["PrivacyInfo.xcprivacy"]["collectedData"])
        sdk = rows["MockSDK.bundle/PrivacyInfo.xcprivacy"]
        self.assertIsNone(sdk["tracking"])
        self.assertEqual(sdk["trackingDomains"], [])
        self.assertEqual(sdk["collectedData"], [{
            "type":"NSPrivacyCollectedDataTypeDeviceID", "linked":True, "tracking":False,
            "purposes":["NSPrivacyCollectedDataTypePurposeAppFunctionality"],
        }])
        self.assertEqual(sdk["requiredReasons"][0]["reasons"], ["CA92.1"])

    def test_missing_or_malformed_manifest_does_not_create_false_success(self):
        with self.assertRaises(ValueError):
            scan(self.app)
        self.write("PrivacyInfo.xcprivacy", {"NSPrivacyCollectedDataTypes": "invalid"})
        with self.assertRaises(ValueError):
            scan(self.app)

    def test_malformed_fields_identify_the_sdk_manifest(self):
        manifest = "MockSDK.bundle/PrivacyInfo.xcprivacy"
        cases = [
            ({"NSPrivacyTracking": "false"}, "NSPrivacyTracking"),
            ({"NSPrivacyTrackingDomains": [1]}, "NSPrivacyTrackingDomains"),
            ({"NSPrivacyCollectedDataTypes": [{"NSPrivacyCollectedDataTypeLinked": 1}]},
             "NSPrivacyCollectedDataTypeLinked"),
            ({"NSPrivacyAccessedAPITypes": [{"NSPrivacyAccessedAPITypeReasons": "CA92.1"}]},
             "NSPrivacyAccessedAPITypeReasons"),
        ]
        for data, field in cases:
            with self.subTest(field=field):
                self.write(manifest, data)
                with self.assertRaisesRegex(ValueError, f"MockSDK.*{field}"):
                    scan(self.app)


if __name__ == "__main__":
    unittest.main()
