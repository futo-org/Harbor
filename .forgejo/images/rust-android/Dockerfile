ARG RUST_IMAGE

# The NDK and SDK are fetched in stages that don't depend on RUST_IMAGE, so a
# change to the rust image doesn't rebuild, export and push their layers again.
FROM debian:trixie-slim@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979 AS downloader
# sdkmanager needs a JRE.
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    unzip \
    openjdk-25-jre-headless \
    && rm -rf /var/lib/apt/lists/*

# Android NDK. cargo-ndk only needs the llvm toolchain, so drop the
# standalone tools we never run.
FROM downloader AS ndk
RUN curl -L -o /tmp/ndk.zip "https://dl.google.com/android/repository/android-ndk-r27c-linux.zip" \
    && unzip -q /tmp/ndk.zip -d /opt \
    && mv /opt/android-ndk-* /opt/android-ndk \
    && rm /tmp/ndk.zip \
    && rm -rf /opt/android-ndk/simpleperf /opt/android-ndk/shader-tools

# Android SDK (for the kotlin-sdk AAR build).
FROM downloader AS sdk
RUN curl -L -o /tmp/cmdline-tools.zip \
      "https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip" \
    && mkdir -p /opt/android-sdk/cmdline-tools \
    && unzip -q /tmp/cmdline-tools.zip -d /opt/android-sdk/cmdline-tools \
    && mv /opt/android-sdk/cmdline-tools/cmdline-tools /opt/android-sdk/cmdline-tools/latest \
    && rm /tmp/cmdline-tools.zip
ENV ANDROID_HOME=/opt/android-sdk
ENV PATH="/opt/android-sdk/cmdline-tools/latest/bin:${PATH}"
# Pin SDK at compileSdk 35.
RUN yes | sdkmanager --licenses > /dev/null \
    && sdkmanager "platforms;android-35" "build-tools;35.0.0" "build-tools;36.0.0" "platform-tools" \
    && rm -rf ${ANDROID_HOME}/.temp

FROM ${RUST_IMAGE}

RUN cargo install cargo-ndk && rm -rf /usr/local/cargo/registry
RUN rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android

# JDK (for the kotlin-sdk AAR build).
RUN apt-get update && apt-get install -y --no-install-recommends \
    openjdk-25-jdk-headless \
    && rm -rf /var/lib/apt/lists/*

# --link makes these layers independent of the ones below them. Keep them after
# the RUN steps, which would otherwise have to unpack them.
COPY --link --from=ndk /opt/android-ndk /opt/android-ndk
COPY --link --from=sdk /opt/android-sdk /opt/android-sdk

ENV ANDROID_NDK_HOME=/opt/android-ndk
ENV ANDROID_HOME=/opt/android-sdk
ENV PATH="/opt/android-sdk/cmdline-tools/latest/bin:/opt/android-ndk/toolchains/llvm/prebuilt/linux-x86_64/bin:${PATH}"
