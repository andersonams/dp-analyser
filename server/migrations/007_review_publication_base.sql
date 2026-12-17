ALTER TABLE sources ADD COLUMN base_publication_id uuid;
ALTER TABLE sources ADD CONSTRAINT sources_base_publication_fk
  FOREIGN KEY (company_id, base_publication_id) REFERENCES publications(company_id, id);

CREATE TABLE publication_snapshot_facts (
  company_id uuid NOT NULL,
  publication_id uuid NOT NULL,
  fact_id uuid NOT NULL,
  fact_publication_id uuid NOT NULL,
  PRIMARY KEY (publication_id, fact_id),
  FOREIGN KEY (company_id, publication_id) REFERENCES publications(company_id, id),
  FOREIGN KEY (company_id, fact_publication_id, fact_id) REFERENCES publication_facts(company_id, publication_id, fact_id)
);
