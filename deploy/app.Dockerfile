# 数智化工作室 - 生产镜像
# 本应用服务端零第三方 npm 运行依赖（仅使用 Node 内置模块），dist/ 为原生前端与 3D 资产。
# 镜像在服务器侧构建（兼容 ARM64 / x86_64），内置 python3 + Pillow 用于封面自动压缩为 WebP，
# 并内置 Piper 神经语音（离线、无需 Key）朗读 Fann 的回答；旧镜像只有系统 SAPI 音色，听起来机械。
# 以非 root 的 node 用户运行；持久化目录 /data 存放加密的 BYOK 配置与封面磁盘缓存。
# 构建上下文＝仓库根，白名单见仓库根 .dockerignore。

FROM node:22-bookworm-slim AS runner

ARG PIPER_VERSION=2023.11.14-2
ARG PIPER_VOICE=zh_CN-huayan-medium
ARG EDGE_TTS_VERSION=7.4.2

ENV NODE_ENV=production \
    STUDIO_HOST=0.0.0.0 \
    STUDIO_PORT=18810 \
    STUDIO_DATA_DIR=/data \
    STUDIO_TTS_PROVIDER=auto \
    STUDIO_TTS_VOICE=zh-CN-XiaoxiaoNeural \
    STUDIO_TTS_BIN=/opt/piper/piper \
    STUDIO_TTS_MODEL=/opt/piper/voices/zh_CN-huayan-medium.onnx

RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 python3-pil python3-pip ca-certificates curl \
    && rm -rf /var/lib/apt/lists/* \
    && ln -sf /usr/bin/python3 /usr/bin/python \
    && python3 -m pip install --no-cache-dir --break-system-packages "edge-tts==${EDGE_TTS_VERSION}" "websockets==13.1" \
    && mkdir -p /app /data /opt \
    && chown -R node:node /app /data

# 离线语音：二进制 + 中文模型在构建时取好，运行期不再联网，也不依赖任何 API Key。
RUN set -eux; \
    arch="$(dpkg --print-architecture)"; \
    case "$arch" in \
      amd64) piper_arch=x86_64 ;; \
      arm64) piper_arch=aarch64 ;; \
      *) echo "unsupported architecture: $arch" >&2; exit 1 ;; \
    esac; \
    curl -fsSL -o /tmp/piper.tgz "https://github.com/rhasspy/piper/releases/download/${PIPER_VERSION}/piper_linux_${piper_arch}.tar.gz"; \
    tar -xzf /tmp/piper.tgz -C /opt; \
    rm -f /tmp/piper.tgz; \
    mkdir -p /opt/piper/voices; \
    curl -fsSL -o "/opt/piper/voices/${PIPER_VOICE}.onnx" "https://huggingface.co/rhasspy/piper-voices/resolve/main/zh/zh_CN/huayan/medium/${PIPER_VOICE}.onnx"; \
    curl -fsSL -o "/opt/piper/voices/${PIPER_VOICE}.onnx.json" "https://huggingface.co/rhasspy/piper-voices/resolve/main/zh/zh_CN/huayan/medium/${PIPER_VOICE}.onnx.json"; \
    chmod +x /opt/piper/piper; \
    /opt/piper/piper --help >/dev/null 2>&1 || true

WORKDIR /app
COPY --chown=node:node digital-studio-prototype/ ./

USER node
EXPOSE 18810
CMD ["node", "studio-container.cjs"]
