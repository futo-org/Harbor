// swift-tools-version: 6.0
import PackageDescription

let package = Package(
  name: "HarborVideoTranscodingCore",
  platforms: [.iOS(.v16), .macOS(.v13)],
  products: [
    .library(
      name: "HarborVideoTranscodingCore",
      targets: ["HarborVideoTranscodingCore"]
    ),
  ],
  targets: [
    .target(name: "HarborVideoTranscodingCore", path: "Core"),
    .testTarget(
      name: "HarborVideoTranscodingCoreTests",
      dependencies: ["HarborVideoTranscodingCore"],
      path: "Tests",
      resources: [.copy("Fixtures")]
    ),
  ]
)
