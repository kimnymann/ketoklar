CREATE TABLE IF NOT EXISTS content_publication_schedule (
 entity_type TEXT NOT NULL CHECK(entity_type IN ('recipe','article')),
 entity_id INTEGER NOT NULL,
 publish_on TEXT NOT NULL,
 PRIMARY KEY(entity_type,entity_id)
);
