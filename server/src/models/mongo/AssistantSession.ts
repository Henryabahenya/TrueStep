import type { Db } from "mongodb";

export interface AssistantMessage {
  role: "user" | "assistant";
  content: string;
  referencedOpportunityIds: string[];
  createdAt: Date;
}

export interface AssistantSessionDocument {
  userPgId: string;
  title: string;
  messages: AssistantMessage[];
  createdAt: Date;
  updatedAt: Date;
}

export async function assistantSessionModel(db: Db) {
  const collection =
    db.collection<AssistantSessionDocument>("assistant_sessions");
  await collection.createIndex({ userPgId: 1, updatedAt: -1 });
  return collection;
}
