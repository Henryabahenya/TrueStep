import { MongoClient } from "mongodb";
import { env } from "./env.js";

export const mongoClient = env.MONGODB_URI
  ? new MongoClient(env.MONGODB_URI, { maxPoolSize: 5 })
  : null;

export async function getMongoDatabase() {
  if (!mongoClient) throw new Error("MONGODB_URI is not configured");
  await mongoClient.connect();
  const uriHasDatabase = /mongodb(?:\+srv)?:\/\/[^/?]+\/[^?]+/.test(
    env.MONGODB_URI ?? "",
  );
  return mongoClient.db(uriHasDatabase ? undefined : "truestep");
}
