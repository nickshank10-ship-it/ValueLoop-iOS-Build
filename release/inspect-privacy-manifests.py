#!/usr/bin/env python3
"""Read-only reporting of Apple privacy manifests in an actual compiled app.

No runtime traffic, user data, device identifiers or credential files are read.
A missing declaration is recorded as null, not as an assertion of no collection.
"""
import argparse
import json
import pathlib
import plistlib


def scan(app):
    app = pathlib.Path(app).resolve(strict=True)
    if not app.is_dir() or app.suffix != ".app":
        raise ValueError("Expected an actual .app directory")
    rows = []
    for path in sorted(app.rglob("PrivacyInfo.xcprivacy")):
        if not path.resolve(strict=True).is_relative_to(app):
            raise ValueError("Manifest resolves outside app: " + str(path.relative_to(app)))
        data = plistlib.loads(path.read_bytes())
        if not isinstance(data, dict):
            raise ValueError("Unexpected manifest shape: " + str(path.relative_to(app)))
        manifest = str(path.relative_to(app))
        try:
            rows.append(project_manifest(data, manifest))
        except ValueError as error:
            raise ValueError(f"{manifest}: {error}") from error
    if not rows:
        raise ValueError("No bundled privacy manifests found")
    return rows


def project_manifest(data, manifest):
    return {
        "manifest": manifest,
        "tracking": read_field(data, "NSPrivacyTracking", bool),
        "trackingDomains": read_field(data, "NSPrivacyTrackingDomains", list),
        "collectedData": project(data, "NSPrivacyCollectedDataTypes", {
            "type": ("NSPrivacyCollectedDataType", str),
            "linked": ("NSPrivacyCollectedDataTypeLinked", bool),
            "tracking": ("NSPrivacyCollectedDataTypeTracking", bool),
            "purposes": ("NSPrivacyCollectedDataTypePurposes", list),
        }),
        "requiredReasons": project(data, "NSPrivacyAccessedAPITypes", {
            "type": ("NSPrivacyAccessedAPIType", str),
            "reasons": ("NSPrivacyAccessedAPITypeReasons", list),
        }),
    }


def project(data, key, fields):
    entries = data.get(key)
    if entries is None:
        return None
    if not isinstance(entries, list) or any(not isinstance(x, dict) for x in entries):
        raise ValueError("Malformed declaration: " + key)
    return [
        {name: read_field(entry, field, expected) for name, (field, expected) in fields.items()}
        for entry in entries
    ]


def read_field(data, key, expected):
    value = data.get(key)
    if value is None:
        return None
    if type(value) is not expected:
        raise ValueError("Malformed declaration: " + key)
    if expected is list and any(not isinstance(item, str) for item in value):
        raise ValueError("Expected a list of strings: " + key)
    return value


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("app", type=pathlib.Path)
    args = parser.parse_args()
    print(json.dumps({"manifests": scan(args.app)}, indent=2, sort_keys=True))
