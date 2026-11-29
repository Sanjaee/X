-- Migration 000013: Manual Crypto Payment Proofs & Monthly Rate Limiting (10 attempts / 30 days)

CREATE TABLE IF NOT EXISTS manual_payment_proofs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    plan_id VARCHAR(50) NOT NULL,
    billing_cycle VARCHAR(20) NOT NULL DEFAULT 'monthly',
    amount_cents INTEGER NOT NULL,
    coin VARCHAR(20) NOT NULL,               -- SOL, BTC, ETH, BNB, XMR
    wallet_address TEXT NOT NULL,            -- Destination address / CA
    contact_type VARCHAR(20) NOT NULL,       -- 'email' or 'whatsapp'
    contact_value VARCHAR(255) NOT NULL,     -- Email address or WhatsApp number input by user
    proof_image_url TEXT NOT NULL,           -- Uploaded screenshot/proof image URL
    tx_hash VARCHAR(255) NULL,               -- Optional transaction hash / note
    status VARCHAR(30) NOT NULL DEFAULT 'pending', -- 'pending', 'approved', 'rejected'
    reviewed_by UUID NULL REFERENCES users(id) ON DELETE SET NULL,
    review_note TEXT NULL,
    reviewed_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_manual_payment_proofs_user_created
    ON manual_payment_proofs(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_manual_payment_proofs_status_created
    ON manual_payment_proofs(status, created_at DESC);
