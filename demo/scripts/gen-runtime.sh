#!/usr/bin/env bash
# 根据 .env 生成 EMQX 的运行时引导文件和自签证书，输出到 demo/.data/emqx/（不入库）。
# 重复执行是安全的：已有证书不会被覆盖。
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a

OUT=".data/emqx"
mkdir -p "$OUT/certs"

# REST API 密钥：key:secret:role
printf '%s:%s:administrator\n' "$EMQX_API_KEY" "$EMQX_API_SECRET" > "$OUT/api-keys.bootstrap"

# 内置数据库认证的初始用户（明文引导，EMQX 导入时加盐哈希）
cat > "$OUT/auth-bootstrap.csv" <<CSV
user_id,password,is_superuser
${MQTT_BACKEND_USER},${MQTT_BACKEND_PASSWORD},true
${MQTT_LAB_USER},${MQTT_LAB_PASSWORD},true
${MQTT_GUEST_USER},${MQTT_GUEST_PASSWORD},false
CSV

# 自签 CA、服务端证书、客户端证书（TLS / mTLS 实验用）
C="$OUT/certs"
if [ ! -f "$C/ca.crt" ]; then
  openssl genrsa -out "$C/ca.key" 2048 2>/dev/null
  openssl req -x509 -new -nodes -key "$C/ca.key" -sha256 -days 825 \
    -subj "/C=CN/O=MQTT Lab/CN=MQTT Lab Root CA" -out "$C/ca.crt"

  openssl genrsa -out "$C/server.key" 2048 2>/dev/null
  openssl req -new -key "$C/server.key" -subj "/C=CN/O=MQTT Lab/CN=emqx" -out "$C/server.csr"
  printf 'subjectAltName=DNS:emqx,DNS:localhost,IP:127.0.0.1\nextendedKeyUsage=serverAuth\n' > "$C/server.ext"
  openssl x509 -req -in "$C/server.csr" -CA "$C/ca.crt" -CAkey "$C/ca.key" -CAcreateserial \
    -days 825 -sha256 -extfile "$C/server.ext" -out "$C/server.crt" 2>/dev/null

  openssl genrsa -out "$C/client.key" 2048 2>/dev/null
  openssl req -new -key "$C/client.key" -subj "/C=CN/O=MQTT Lab/CN=LSVLAB00000000001" -out "$C/client.csr"
  printf 'extendedKeyUsage=clientAuth\n' > "$C/client.ext"
  openssl x509 -req -in "$C/client.csr" -CA "$C/ca.crt" -CAkey "$C/ca.key" -CAcreateserial \
    -days 825 -sha256 -extfile "$C/client.ext" -out "$C/client.crt" 2>/dev/null
  rm -f "$C"/*.csr "$C"/*.ext "$C"/*.srl
  chmod 644 "$C"/*.crt "$C"/*.key
  echo "已生成自签证书：$C"
else
  echo "证书已存在，跳过：$C"
fi
echo "运行时文件就绪：$OUT"
