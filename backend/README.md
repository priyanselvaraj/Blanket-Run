# Blanket Run — AWS SAM & Lambda Reference Architecture

This folder holds the **AWS SAM + Node.js 20 + DynamoDB** backend source for Blanket Run:

- **`backend/handlers/`** — Single-table `BlanketRunTable` handlers (`getState.mjs`, `upsertRequest.mjs`, `claimRequest.mjs`, `deliverRequest.mjs`, `resetState.mjs`) referenced by `infra/template.yaml`.
- **`backend/src/` & `backend/template.yaml`** — Multi-table TypeScript SAM reference handlers (`CollectionPoints`, `Deliveries`).

## Local Open-Source Validation & Build (No AWS Account Needed)

```powershell
sam validate -t infra/template.yaml --region ap-south-1
sam build -t infra/template.yaml
```

*(Note: No live AWS account or cloud deployment was used for the hackathon demo; the Next.js app runs locally in `Mock Mode · Atomic Lock (Local)` mirroring `claimRequest.mjs`'s conditional transaction logic.)*
