ALTER TABLE fact_versions ADD CONSTRAINT fact_versions_company_fact_id UNIQUE (company_id, fact_id, id);
ALTER TABLE sources ADD CONSTRAINT sources_company_id_version UNIQUE (company_id, id, version_id);

CREATE TABLE publications (
  id uuid PRIMARY KEY,
  company_id uuid NOT NULL REFERENCES companies(id),
  import_id uuid NOT NULL,
  revision integer NOT NULL,
  author_id uuid NOT NULL REFERENCES users(id),
  formula_version integer NOT NULL DEFAULT 1,
  sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  UNIQUE (company_id, import_id, revision),
  FOREIGN KEY (company_id, import_id) REFERENCES imports(company_id, id)
);

CREATE TABLE publication_facts (
  company_id uuid NOT NULL,
  publication_id uuid NOT NULL,
  fact_id uuid NOT NULL,
  version_id uuid NOT NULL,
  source_id uuid NOT NULL REFERENCES sources(id),
  previous_publication_id uuid,
  PRIMARY KEY (publication_id, fact_id),
  UNIQUE (company_id, publication_id, fact_id),
  FOREIGN KEY (company_id, publication_id) REFERENCES publications(company_id, id),
  FOREIGN KEY (company_id, fact_id) REFERENCES facts(company_id, id),
  FOREIGN KEY (company_id, fact_id, version_id) REFERENCES fact_versions(company_id, fact_id, id),
  FOREIGN KEY (company_id, source_id, version_id) REFERENCES sources(company_id, id, version_id),
  FOREIGN KEY (company_id, previous_publication_id) REFERENCES publications(company_id, id)
);

CREATE TABLE current_published_facts (
  company_id uuid NOT NULL,
  fact_id uuid NOT NULL,
  publication_id uuid NOT NULL,
  PRIMARY KEY (company_id, fact_id),
  FOREIGN KEY (company_id, fact_id) REFERENCES facts(company_id, id),
  FOREIGN KEY (company_id, publication_id, fact_id) REFERENCES publication_facts(company_id, publication_id, fact_id)
);

CREATE TABLE publication_aggregates (
  company_id uuid NOT NULL,
  publication_id uuid NOT NULL,
  competence date NOT NULL CHECK (extract(day FROM competence) = 1),
  employment_id uuid,
  data jsonb NOT NULL,
  FOREIGN KEY (company_id, publication_id) REFERENCES publications(company_id, id),
  FOREIGN KEY (company_id, employment_id) REFERENCES employments(company_id, id)
);
CREATE UNIQUE INDEX publication_aggregates_company ON publication_aggregates(publication_id, competence) WHERE employment_id IS NULL;
CREATE UNIQUE INDEX publication_aggregates_employment ON publication_aggregates(publication_id, competence, employment_id) WHERE employment_id IS NOT NULL;
