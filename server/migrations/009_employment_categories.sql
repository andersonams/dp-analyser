ALTER TABLE imports ADD COLUMN category text CHECK (category IN ('obra', 'incorporacao'));
ALTER TABLE imports ADD COLUMN category_basis jsonb NOT NULL DEFAULT '{}'::jsonb;
CREATE TABLE import_employment_categories (
  company_id uuid NOT NULL,
  import_id uuid NOT NULL,
  employment_id uuid NOT NULL,
  category text NOT NULL CHECK (category IN ('obra', 'incorporacao')),
  PRIMARY KEY (import_id, employment_id),
  FOREIGN KEY (company_id, import_id) REFERENCES imports(company_id, id),
  FOREIGN KEY (company_id, employment_id) REFERENCES employments(company_id, id)
);
CREATE TABLE publication_employment_categories (
  company_id uuid NOT NULL,
  publication_id uuid NOT NULL,
  employment_id uuid NOT NULL,
  category text NOT NULL CHECK (category IN ('obra', 'incorporacao')),
  person_payload jsonb,
  PRIMARY KEY (publication_id, employment_id),
  UNIQUE (company_id, publication_id, employment_id),
  FOREIGN KEY (company_id, publication_id) REFERENCES publications(company_id, id),
  FOREIGN KEY (company_id, employment_id) REFERENCES employments(company_id, id)
);
CREATE TABLE current_employment_categories (
  company_id uuid NOT NULL,
  employment_id uuid NOT NULL,
  publication_id uuid NOT NULL,
  PRIMARY KEY (company_id, employment_id),
  FOREIGN KEY (company_id, employment_id) REFERENCES employments(company_id, id),
  FOREIGN KEY (company_id, publication_id, employment_id) REFERENCES publication_employment_categories(company_id, publication_id, employment_id)
);
CREATE TABLE publication_category_aggregates (
  company_id uuid NOT NULL,
  publication_id uuid NOT NULL,
  competence date NOT NULL,
  category text NOT NULL CHECK (category IN ('obra', 'incorporacao', 'unclassified')),
  data jsonb NOT NULL,
  PRIMARY KEY (publication_id, competence, category),
  FOREIGN KEY (company_id, publication_id) REFERENCES publications(company_id, id)
);
