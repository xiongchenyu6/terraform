# autolife-sub

hysteria2 订阅端点 Worker,`sub.panda.qzz.io` 的自定义域绑定在 `../../cloudflare.tf`
(`cloudflare_workers_custom_domain.sub`)。按 User-Agent 返回 Clash YAML 或 base64 链接。

仓库公开,源码不含密钥。密钥都是 Worker secret:

| secret | 内容 |
|---|---|
| `TOKEN` | 订阅 URL 里的 `?token=` |
| `PASSWORD` | 各节点共用的 hysteria2 密码 |
| `LUBANCAT_PASSWORD` | lubancat 已轮换的密码(nixos 仓库 `secrets/sing-box-rotation.yaml`) |

部署(account ID 见 `../../variables.tf` 的 `cloudflare_account_id`):

```sh
export CLOUDFLARE_ACCOUNT_ID=<account id>
npx wrangler secret put TOKEN      # 只在新建或轮换时需要
npx wrangler deploy
```

加节点:改 `worker.js` 里的 `NODES`;密码不同的节点用 `passwordSecret` 指向单独的 secret。
