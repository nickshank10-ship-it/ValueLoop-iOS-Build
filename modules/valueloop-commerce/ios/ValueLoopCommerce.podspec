Pod::Spec.new do |s|
  s.name = 'ValueLoopCommerce'
  s.version = '0.1.0'
  s.summary = 'Native StoreKit bridge for ValueLoop'
  s.description = 'A narrow, local StoreKit bridge for a single verified non-consumable.'
  s.license = 'UNLICENSED'
  s.author = 'ValueLoop'
  s.homepage = 'https://github.com/nickshank10-ship-it/ValueLoop-iOS'
  s.source = { :git => s.homepage }
  s.platforms = { :ios => '16.4' }
  s.swift_version = '5.9'
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.dependency 'Google-Mobile-Ads-SDK', '13.13.0'
  s.frameworks = 'StoreKit'
  s.source_files = '**/*.swift'
end
