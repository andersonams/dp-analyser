ALTER TABLE sources DROP CONSTRAINT sources_pkey;
ALTER TABLE sources ADD COLUMN id uuid PRIMARY KEY DEFAULT gen_random_uuid();
ALTER TABLE sources ADD COLUMN status text NOT NULL DEFAULT 'uncertain' CHECK (status IN ('new', 'equal', 'different', 'uncertain'));
ALTER TABLE sources ADD COLUMN previous_version_id uuid REFERENCES fact_versions(id);
ALTER TABLE sources ADD CONSTRAINT sources_import_version_page UNIQUE (import_id, version_id, page);
