// AutoLife hysteria2 订阅端点。带 ?token= 鉴权,泄露就换 token,无需改服务器密码。
// 密钥全部是 Worker secret(本仓库公开,源码里不放任何密钥):
//   TOKEN              订阅 token
//   PASSWORD           各节点共用的 hysteria2 密码
//   LUBANCAT_PASSWORD  lubancat 已轮换的密码(= nixos 仓库 secrets/sing-box-rotation.yaml)
// 设置: npx wrangler secret put <NAME>
//
// 两种输出格式,自动协商:
//   - Clash/mihomo 内核(Clash Meta / ClashMi / Stash 等)要 YAML;
//     它们的 User-Agent 带 clash/mihomo,或显式 ?format=clash。
//   - 其它通用客户端(Karing / sing-box / v2rayN…)要 base64(每行一条链接)。
// 曾经只返回 base64,Clash 客户端会报
// "yaml: cannot unmarshal !!str aHlzdGV... into config.RawConfig"。

const NODES = [
  { name: "AutoLife-oracle-amd-001", server: "213.35.97.233", sni: "panda.qzz.io" },
  { name: "AutoLife-oracle-amd-002", server: "213.35.117.232", sni: "panda.qzz.io" },
  { name: "AutoLife-lubancat", server: "203.116.95.146", sni: "hy2-lubancat.panda.qzz.io", passwordSecret: "LUBANCAT_PASSWORD" },
];
const PORT = 8443;

const pw = (env, n) => (n.passwordSecret ? env[n.passwordSecret] : env.PASSWORD);

function linksFormat(env) {
  return NODES.map(
    (n) =>
      `hysteria2://${encodeURIComponent(pw(env, n))}@${n.server}:${PORT}/?sni=${n.sni}#${n.name}`,
  ).join("\n");
}

function clashFormat(env) {
  const proxies = NODES.map(
    (n) =>
      `  - name: "${n.name}"\n` +
      `    type: hysteria2\n` +
      `    server: ${n.server}\n` +
      `    port: ${PORT}\n` +
      `    password: "${pw(env, n)}"\n` +
      `    sni: ${n.sni}\n` +
      `    skip-cert-verify: false\n` +
      `    udp: true`,
  ).join("\n");
  const names = NODES.map((n) => `      - "${n.name}"`).join("\n");
  // 国内优化要点:
  //  - DNS 分流:国内域名用运营商/阿里 DNS 直解(快且 CDN 就近),
  //    国外域名走代理侧 DoH,避免污染和 CDN 绕路。fake-ip 让连接建立更快。
  //  - 规则集用 geosite/geoip 二进制,覆盖比手写规则全,首次拉取后本地缓存。
  //  - 国内直连、国外走 AUTO(url-test 实测选最快),局域网/私有地址直连。
  return `# AutoLife hysteria2 — 国内优化配置
mixed-port: 7890
allow-lan: false
mode: rule
log-level: warning
ipv6: true
unified-delay: true
tcp-concurrent: true
find-process-mode: off
global-client-fingerprint: chrome

profile:
  store-selected: true
  store-fake-ip: true

sniffer:
  enable: true
  sniff:
    HTTP:
      ports: [80, 8080-8880]
      override-destination: true
    TLS:
      ports: [443, 8443]
    QUIC:
      ports: [443, 8443]
  skip-domain:
    - "Mijia Cloud"
    - "+.push.apple.com"

dns:
  enable: true
  listen: 0.0.0.0:1053
  ipv6: true
  enhanced-mode: fake-ip
  fake-ip-range: 198.18.0.1/16
  fake-ip-filter:
    - "*.lan"
    - "*.local"
    - "+.msftconnecttest.com"
    - "+.msftncsi.com"
    - "localhost.ptlogin2.qq.com"
    - "+.srv.nintendo.net"
    - "+.stun.playstation.net"
    - "+.xboxlive.com"
  default-nameserver:
    - 223.5.5.5
    - 119.29.29.29
  nameserver:
    - https://223.5.5.5/dns-query
    - https://1.12.12.12/dns-query
  proxy-server-nameserver:
    - https://223.5.5.5/dns-query
  nameserver-policy:
    "geosite:cn,private":
      - https://223.5.5.5/dns-query
      - https://1.12.12.12/dns-query
    "geosite:geolocation-!cn":
      - https://1.1.1.1/dns-query
      - https://8.8.8.8/dns-query

proxies:
${proxies}

proxy-groups:
  - name: "AutoLife"
    type: select
    proxies:
      - "AUTO"
${names}
      - DIRECT
  - name: "AUTO"
    type: url-test
    # 用 Cloudflare 的 204 探测:国内可达性好过 gstatic,不会误判全部超时
    url: https://cp.cloudflare.com/generate_204
    interval: 180
    tolerance: 80
    lazy: true
    proxies:
${names}
  - name: "国内"
    type: select
    proxies:
      - DIRECT
      - "AutoLife"

rule-providers:
  reject:
    type: http
    behavior: domain
    format: text
    url: https://raw.githubusercontent.com/Loyalsoldier/clash-rules/release/reject.txt
    path: ./ruleset/reject.txt
    interval: 86400
  cncidr:
    type: http
    behavior: ipcidr
    format: text
    url: https://raw.githubusercontent.com/Loyalsoldier/clash-rules/release/cncidr.txt
    path: ./ruleset/cncidr.txt
    interval: 86400

rules:
  # 局域网/本机直连
  - GEOIP,private,DIRECT,no-resolve
  - RULE-SET,reject,REJECT
  # 国内常见服务直连(域名层,先于 IP 判定,省一次解析)
  - GEOSITE,private,DIRECT
  - GEOSITE,cn,国内
  - GEOSITE,apple-cn,国内
  - GEOSITE,steam@cn,国内
  # 明确的境外服务走代理
  - GEOSITE,geolocation-!cn,AutoLife
  # IP 兜底:国内 IP 直连,其余走代理
  - RULE-SET,cncidr,国内
  - GEOIP,CN,国内
  - MATCH,AutoLife
`;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!env.TOKEN || url.searchParams.get("token") !== env.TOKEN) {
      return new Response("Forbidden", { status: 403 });
    }

    const ua = (request.headers.get("user-agent") || "").toLowerCase();
    const want = (url.searchParams.get("format") || "").toLowerCase();
    const wantClash =
      want === "clash" ||
      (want !== "base64" && /clash|mihomo|meta|stash/.test(ua));

    const body = wantClash
      ? clashFormat(env)
      : btoa(unescape(encodeURIComponent(linksFormat(env))));

    return new Response(body, {
      headers: {
        "content-type": "text/plain; charset=utf-8",
        // 建议客户端每 12h 更新一次
        "profile-update-interval": "12",
      },
    });
  },
};
