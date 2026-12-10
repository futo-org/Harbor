require 'json'

package = JSON.parse(File.read(File.join(__dir__, '..', 'package.json')))

Pod::Spec.new do |s|
  s.name           = 'HarborVideoTranscoding'
  s.version        = package['version']
  s.summary        = package['description']
  s.description    = package['description']
  s.license        = package['license']
  s.author         = package['author']
  s.homepage       = package['homepage']
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '6.0'
  s.source         = { git: 'https://gitlab.futo.org/polycentric/polycentric.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = 'Core/**/*.swift', 'HarborVideoTranscodingModule.swift'
  s.exclude_files = 'Tests/**', 'Package.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
