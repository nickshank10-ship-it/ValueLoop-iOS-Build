"""Check generated native project before attempting any Apple distribution signing."""
import json
import plistlib
import re
from pathlib import Path

root=Path(__file__).resolve().parent.parent
expo=json.loads((root/'app.json').read_text())['expo']
expected_bundle='app.p5ea32911fa4e49ae9f5330c282e5943e'
assert expo['ios']['bundleIdentifier']==expected_bundle, 'Unexpected bundle ID'
assert expo['slug'] == 'valueloop-beta', 'Unexpected Expo slug'
app=root/'ios'/'ValueLoop'
info=plistlib.loads((app/'Info.plist').read_bytes())
entitlements=plistlib.loads((app/'ValueLoop.entitlements').read_bytes())
privacy=plistlib.loads((app/'PrivacyInfo.xcprivacy').read_bytes())
project=(root/'ios'/'ValueLoop.xcodeproj'/'project.pbxproj').read_text()
assert info['CFBundleShortVersionString']==expo['version'], 'Native version differs from app configuration'
assert info['CFBundleVersion']==expo['ios']['buildNumber'], 'Native build number differs from app configuration'
assert f'PRODUCT_BUNDLE_IDENTIFIER = "{expected_bundle}";' in project or f'PRODUCT_BUNDLE_IDENTIFIER = {expected_bundle};' in project, 'Generated project has incorrect app bundle'
assert 'aps-environment' not in entitlements, 'Unexpected remote push entitlement'
assert 'remote-notification' not in info.get('UIBackgroundModes',[]), 'Unexpected remote background notification capability'
assert privacy.get('NSPrivacyTracking') is False, 'Unexpected app privacy tracking declaration'
assert info.get('GADApplicationIdentifier')=='ca-app-pub-7220604926474072~6107871946', 'AdMob app ID mismatch'
assert info.get('GADDelayAppMeasurementInit') is True, 'AdMob measurement must be delayed'
assert 'NSUserTrackingUsageDescription' not in info, 'Unexpected tracking permission prompt'
# These declarations belong to the app target. Review linked SDKs separately.
assert not privacy.get('NSPrivacyTrackingDomains'), 'Unexpected app tracking domains'
assert privacy.get('NSPrivacyCollectedDataTypes', []) == [], 'Unexpected app data collection declarations'

# Keep the staged StoreKit bridge disabled in this branch.
commerce=(root/'modules'/'valueloop-commerce'/'ios'/'ValueLoopCommerceModule.swift').read_text()
assert re.findall(r'^\s*private let purchaseEnabled\s*=\s*(\w+)\s*$', commerce, re.MULTILINE)==['false'], 'StoreKit must stay disabled on this branch'
assert re.findall(r'^\s*private let productID\s*=\s*"([^"]+)"\s*$', commerce, re.MULTILINE)==[expected_bundle+'.proreports'], 'StoreKit product ID does not match ValueLoop'
print('Verified ValueLoop Expo, submission and generated native configuration and disabled purchase scaffold.')
