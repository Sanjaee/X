CREATE TABLE IF NOT EXISTS scheduled_posts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content TEXT NOT NULL DEFAULT '',
    media_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    inline_media JSONB NOT NULL DEFAULT '[]'::jsonb,
    reply_to_id UUID NULL REFERENCES posts(id) ON DELETE SET NULL,
    quote_post_id UUID NULL REFERENCES posts(id) ON DELETE SET NULL,
    community_id UUID NULL,
    community_slug TEXT NOT NULL DEFAULT '',
    scheduled_at TIMESTAMPTZ NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    published_post_id UUID NULL REFERENCES posts(id) ON DELETE SET NULL,
    error_message TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_scheduled_posts_due
    ON scheduled_posts (scheduled_at ASC)
    WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_scheduled_posts_author_status
    ON scheduled_posts (author_id, status, scheduled_at ASC);
