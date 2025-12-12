# nanalytics

To install dependencies:

```bash
bun install
```

Create a `.env` file:

```bash
cp .env.example .env
# then fill in:
# PRIV_HEX=<private key hex>
# CVM_PUBKEY=<cvm server pubkey>
```

To run:

```bash
bun run index.ts
```

This project was created using `bun init` in bun v1.3.0. [Bun](https://bun.com) is a fast all-in-one JavaScript runtime.
