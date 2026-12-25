import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1766620800000 implements MigrationInterface {
  name = 'InitialSchema1766620800000';

  async up(queryRunner: QueryRunner): Promise<void> {
    for (const statement of [...this.tables(), ...this.fullTextSearch()]) {
      await queryRunner.query(statement);
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    for (const statement of [
      `DROP TABLE "node_entries_fts"`,
      `DROP TABLE "nodes_fts"`,
      `DROP TABLE "links"`,
      `DROP TABLE "node_anchors"`,
      `DROP TABLE "node_entries"`,
      `DROP TABLE "nodes"`,
      `DROP TABLE "projects"`,
    ]) {
      await queryRunner.query(statement);
    }
  }

  private tables(): string[] {
    return [
      `CREATE TABLE "projects" (
        "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
        "name" text NOT NULL,
        "root_path" text,
        "description" text,
        "created_at" datetime NOT NULL DEFAULT (datetime('now')),
        CONSTRAINT "UQ_2187088ab5ef2a918473cb99007" UNIQUE ("name")
      )`,

      `CREATE TABLE "nodes" (
        "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
        "project_id" integer,
        "type" text NOT NULL,
        "title" text NOT NULL,
        "summary" text NOT NULL,
        "status" text NOT NULL DEFAULT ('active'),
        "created_at" datetime NOT NULL DEFAULT (datetime('now')),
        "updated_at" datetime NOT NULL DEFAULT (datetime('now')),
        CONSTRAINT "FK_8c18b753688ef7a684395df856e" FOREIGN KEY ("project_id") REFERENCES "projects" ("id") ON DELETE RESTRICT ON UPDATE NO ACTION
      )`,
      `CREATE UNIQUE INDEX "uq_nodes_global_title" ON "nodes" ("title") WHERE "project_id" IS NULL`,
      `CREATE UNIQUE INDEX "uq_nodes_project_title" ON "nodes" ("project_id", "title") WHERE "project_id" IS NOT NULL`,

      `CREATE TABLE "node_entries" (
        "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
        "node_id" integer NOT NULL,
        "kind" text NOT NULL,
        "content" text NOT NULL,
        "status" text NOT NULL DEFAULT ('active'),
        "created_at" datetime NOT NULL DEFAULT (datetime('now')),
        "updated_at" datetime NOT NULL DEFAULT (datetime('now')),
        "last_verified_at" datetime,
        CONSTRAINT "FK_e25fbeef94783011e4a3e32f69e" FOREIGN KEY ("node_id") REFERENCES "nodes" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )`,
      `CREATE INDEX "ix_node_entries_node" ON "node_entries" ("node_id")`,

      `CREATE TABLE "node_anchors" (
        "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
        "node_id" integer NOT NULL,
        "kind" text NOT NULL,
        "value" text NOT NULL,
        CONSTRAINT "FK_5b7d918f1c34f0de6bd40740218" FOREIGN KEY ("node_id") REFERENCES "nodes" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )`,
      `CREATE INDEX "ix_node_anchors_kind_value" ON "node_anchors" ("kind", "value")`,
      `CREATE UNIQUE INDEX "uq_node_anchors_node_kind_value" ON "node_anchors" ("node_id", "kind", "value")`,

      `CREATE TABLE "links" (
        "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
        "source_id" integer NOT NULL,
        "target_id" integer NOT NULL,
        "type" text NOT NULL,
        "note" text,
        "created_at" datetime NOT NULL DEFAULT (datetime('now')),
        CONSTRAINT "ck_links_no_self_link" CHECK ("source_id" <> "target_id"),
        CONSTRAINT "FK_97c0703bf341c301636c2ce51a5" FOREIGN KEY ("source_id") REFERENCES "nodes" ("id") ON DELETE CASCADE ON UPDATE NO ACTION,
        CONSTRAINT "FK_42a940392d8b87fec5771d89cd4" FOREIGN KEY ("target_id") REFERENCES "nodes" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )`,
      `CREATE INDEX "ix_links_target" ON "links" ("target_id")`,
      `CREATE UNIQUE INDEX "uq_links_source_target_type" ON "links" ("source_id", "target_id", "type")`,
    ];
  }

  // External-content FTS5 tables, kept in sync by triggers.
  private fullTextSearch(): string[] {
    return [
      `CREATE VIRTUAL TABLE "nodes_fts" USING fts5(title, summary, content='nodes', content_rowid='id')`,
      `CREATE TRIGGER "nodes_fts_insert" AFTER INSERT ON "nodes" BEGIN
        INSERT INTO "nodes_fts"(rowid, title, summary) VALUES (new.id, new.title, new.summary);
      END`,
      `CREATE TRIGGER "nodes_fts_delete" AFTER DELETE ON "nodes" BEGIN
        INSERT INTO "nodes_fts"("nodes_fts", rowid, title, summary) VALUES ('delete', old.id, old.title, old.summary);
      END`,
      `CREATE TRIGGER "nodes_fts_update" AFTER UPDATE OF "title", "summary" ON "nodes" BEGIN
        INSERT INTO "nodes_fts"("nodes_fts", rowid, title, summary) VALUES ('delete', old.id, old.title, old.summary);
        INSERT INTO "nodes_fts"(rowid, title, summary) VALUES (new.id, new.title, new.summary);
      END`,

      `CREATE VIRTUAL TABLE "node_entries_fts" USING fts5(content, content='node_entries', content_rowid='id')`,
      `CREATE TRIGGER "node_entries_fts_insert" AFTER INSERT ON "node_entries" BEGIN
        INSERT INTO "node_entries_fts"(rowid, content) VALUES (new.id, new.content);
      END`,
      `CREATE TRIGGER "node_entries_fts_delete" AFTER DELETE ON "node_entries" BEGIN
        INSERT INTO "node_entries_fts"("node_entries_fts", rowid, content) VALUES ('delete', old.id, old.content);
      END`,
      `CREATE TRIGGER "node_entries_fts_update" AFTER UPDATE OF "content" ON "node_entries" BEGIN
        INSERT INTO "node_entries_fts"("node_entries_fts", rowid, content) VALUES ('delete', old.id, old.content);
        INSERT INTO "node_entries_fts"(rowid, content) VALUES (new.id, new.content);
      END`,
    ];
  }
}
