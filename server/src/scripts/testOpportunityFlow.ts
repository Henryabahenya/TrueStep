import dotenv from "dotenv";
import crypto from "node:crypto";
import path from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import { Pool } from "pg";
import { MongoClient, ObjectId } from "mongodb";

for (const candidate of [path.resolve(process.cwd(), "../.env"), path.resolve(process.cwd(), "../../.env")]) dotenv.config({ path: candidate });

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is required");

const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_URL.includes("sslmode=require") ? { rejectUnauthorized: false } : false });
const mongo = new MongoClient(process.env.MONGODB_URI);
const dbNameMatch = /mongodb(?:\+srv)?:\/\/[^/?]+\/([^?]+)/.exec(process.env.MONGODB_URI);
const mongoDb = mongo.db(dbNameMatch?.[1] ?? "truestep");
const port = Number(process.env.PORT ?? 5000);
const base = `http://127.0.0.1:${port}`;
const suffix = `${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
const adminEmail = `opps-admin-${suffix}@example.com`;
const orgEmail = `opps-org-${suffix}@example.com`;
const seekerEmail = `opps-seeker-${suffix}@example.com`;
const password = "TestPassword123!";
const failures: string[] = [];
let server: ChildProcess | null = null;
let adminId = ""; let orgId = ""; let ownerId = ""; let seekerId = ""; let opportunityId = "";

function hashPassword(value: string) { const salt=crypto.randomBytes(16).toString("hex"); const hash=crypto.pbkdf2Sync(value,salt,100_000,64,"sha512").toString("hex"); return `pbkdf2$100000$${salt}$${hash}`; }
function check(condition: unknown,message:string){ if(!condition) failures.push(message); }
async function request(method:string,route:string,body?:unknown,token?:string){ const r=await fetch(`${base}${route}`,{method,headers:{"content-type":"application/json",...(token?{authorization:`Bearer ${token}`}:{})},body:body===undefined?undefined:JSON.stringify(body)});let data:any=null;try{data=await r.json()}catch{}return{status:r.status,data}; }
async function wait(){for(let i=0;i<60;i++){try{await fetch(`${base}/api/health`);return true}catch{}await new Promise(r=>setTimeout(r,250));}return false}
async function cleanup(){ await pool.query("DELETE FROM admin_audit_logs WHERE admin_id=$1",[adminId]).catch(()=>undefined); await pool.query("DELETE FROM users WHERE email=$1 OR email=$2 OR email=$3",[adminEmail,orgEmail,seekerEmail]).catch(()=>undefined); await pool.query("DELETE FROM organizations WHERE id=$1",[orgId]).catch(()=>undefined); await mongoDb.collection("opportunities").deleteMany({ organizationPgId: orgId }); await mongoDb.collection("seeker_profiles").deleteMany({ seekerPgId: seekerId }); await mongoDb.collection("seeker_saved").deleteMany({ seekerPgId: seekerId }); await mongoDb.collection("seeker_applications").deleteMany({ seekerPgId: seekerId }); }

try {
  await pool.query(`CREATE EXTENSION IF NOT EXISTS pgcrypto;
    CREATE TABLE IF NOT EXISTS users (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),email TEXT UNIQUE NOT NULL,password_hash TEXT NOT NULL,role TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'active',organization_id UUID,email_verified_at TIMESTAMPTZ,email_verification_token TEXT,name TEXT,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
    ALTER TABLE users ADD COLUMN IF NOT EXISTS name TEXT; ALTER TABLE users ADD COLUMN IF NOT EXISTS organization_id UUID; ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;
    CREATE TABLE IF NOT EXISTS organizations (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),name TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending_verification',verification_status TEXT NOT NULL DEFAULT 'pending',owner_user_id UUID,verified_by UUID,verified_at TIMESTAMPTZ,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
    ALTER TABLE organizations ADD COLUMN IF NOT EXISTS verified_by UUID; ALTER TABLE organizations ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;
    CREATE TABLE IF NOT EXISTS admin_audit_logs (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),admin_id UUID NOT NULL,action_type TEXT NOT NULL,target_type TEXT NOT NULL,target_id UUID NOT NULL,reason TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
    ALTER TABLE admin_audit_logs ALTER COLUMN target_id TYPE TEXT USING target_id::text;`);

  const admin=await pool.query<{id:string}>('INSERT INTO users(email,password_hash,role,status,email_verified_at,name) VALUES($1,$2,\'admin\',\'active\',now(),\'Opportunity Admin\') RETURNING id',[adminEmail,hashPassword(password)]); adminId=admin.rows[0]!.id;
  const org=await pool.query<{id:string}>('INSERT INTO organizations(name,status,verification_status) VALUES($1,\'active\',\'verified\') RETURNING id',[`Opportunity Org ${suffix}`]); orgId=org.rows[0]!.id;
  const owner=await pool.query<{id:string}>('INSERT INTO users(email,password_hash,role,status,organization_id,email_verified_at,name) VALUES($1,$2,\'organization\',\'active\',$3,now(),\'Organization Owner\') RETURNING id',[orgEmail,hashPassword(password),orgId]); ownerId=owner.rows[0]!.id;
  await pool.query("UPDATE organizations SET owner_user_id=$1,verified_by=$2,verified_at=now() WHERE id=$3",[ownerId,adminId,orgId]);
  const seeker=await pool.query<{id:string}>('INSERT INTO users(email,password_hash,role,status,email_verified_at,name) VALUES($1,$2,\'seeker\',\'active\',now(),\'Opportunity Seeker\') RETURNING id',[seekerEmail,hashPassword(password)]); seekerId=seeker.rows[0]!.id;

  await cleanup();
  // Reinsert after cleanup removed test records
  const adminRe=await pool.query<{id:string}>('INSERT INTO users(email,password_hash,role,status,email_verified_at,name) VALUES($1,$2,\'admin\',\'active\',now(),\'Opportunity Admin\') RETURNING id',[adminEmail,hashPassword(password)]); adminId=adminRe.rows[0]!.id;
  const orgRe=await pool.query<{id:string}>('INSERT INTO organizations(name,status,verification_status) VALUES($1,\'active\',\'verified\') RETURNING id',[`Opportunity Org ${suffix}`]); orgId=orgRe.rows[0]!.id;
  const ownerRe=await pool.query<{id:string}>('INSERT INTO users(email,password_hash,role,status,organization_id,email_verified_at,name) VALUES($1,$2,\'organization\',\'active\',$3,now(),\'Organization Owner\') RETURNING id',[orgEmail,hashPassword(password),orgId]); ownerId=ownerRe.rows[0]!.id;
  await pool.query("UPDATE organizations SET owner_user_id=$1,verified_by=$2,verified_at=now() WHERE id=$3",[ownerId,adminId,orgId]);
  const seekerRe=await pool.query<{id:string}>('INSERT INTO users(email,password_hash,role,status,email_verified_at,name) VALUES($1,$2,\'seeker\',\'active\',now(),\'Opportunity Seeker\') RETURNING id',[seekerEmail,hashPassword(password)]); seekerId=seekerRe.rows[0]!.id;

  server=spawn(process.execPath,["--import","tsx","src/server.ts"],{cwd:path.resolve(process.cwd().endsWith("server")?process.cwd():path.join(process.cwd(),"server")),env:process.env,stdio:["ignore","pipe","pipe"]});
  if(!(await wait())) throw new Error("Temporary server did not start");

  const orgLogin=await request("POST","/api/auth/login",{email:orgEmail,password}); const orgToken=orgLogin.data?.token; check(orgLogin.status===200,"Organization login failed");
  let submitted:any=null;
  if(orgToken){ const r=await request("POST","/api/org/opportunities",{title:`Test Fellowship ${suffix}`,category:"Fellowships",description:"A detailed fellowship opportunity for technology learners.",isPaid:true,requiredSkills:["JavaScript"]},orgToken); submitted=r.data?.opportunity; check(r.status===201,`Organization submission returned ${r.status}: ${JSON.stringify(r.data)}`); opportunityId=submitted?._id??""; check(submitted?.status=== "pending","Submitted opportunity was not pending"); }
  if(opportunityId){ const publicBefore=await request("GET",`/api/opportunities/${opportunityId}`); check(publicBefore.status===404,`Pending opportunity was publicly visible (${publicBefore.status}): ${JSON.stringify(publicBefore.data)}`); }

  const adminLogin=await request("POST","/api/auth/login",{email:adminEmail,password}); const adminToken=adminLogin.data?.token;
  if(adminToken&&opportunityId){ const review=await request("POST",`/api/admin/opportunities/${opportunityId}/review`,{action:"approve",reason:`Approved opportunity flow ${suffix}`},adminToken); check(review.status===200,`Opportunity approval returned ${review.status}: ${JSON.stringify(review.data)}`); }
  if(opportunityId){ const publicAfter=await request("GET",`/api/opportunities/${opportunityId}`); check(publicAfter.status===200,`Approved opportunity was not public (${publicAfter.status}): ${JSON.stringify(publicAfter.data)}`); }

  const seekerLogin=await request("POST","/api/auth/login",{email:seekerEmail,password}); const seekerToken=seekerLogin.data?.token;
  if(seekerToken){
    const profile=await request("PUT","/api/seeker/profile",{fullName:"Opportunity Seeker",country:"Kenya",educationLevel:"Bachelor",skills:["JavaScript"],interests:["Technology"],preferredCategories:["Fellowships"],languages:["English"]},seekerToken); check(profile.status===200,`Seeker profile update returned ${profile.status}`);
    const dashboard=await request("GET","/api/seeker/dashboard",undefined,seekerToken); check(dashboard.status===200,`Seeker dashboard returned ${dashboard.status}`); check((dashboard.data?.recommended ?? []).some((o:any)=>o.category=== "Fellowships"),"Personalized fellowship recommendation was missing");
    if(opportunityId){ const save=await request("POST",`/api/seeker/saved/${opportunityId}`,undefined,seekerToken); check(save.status===201,`Save returned ${save.status}`); const app=await request("POST",`/api/seeker/applications/${opportunityId}`,{status:"in_progress",notes:"Preparing application"},seekerToken); check(app.status===201,`Application tracking returned ${app.status}`); }
  }
} catch(error:any) { failures.push(`Test runner failed: ${error instanceof Error?error.message:String(error)}`); }
finally { await cleanup(); if(server) server.kill("SIGTERM"); await mongo.close(); await pool.end(); }

if(failures.length){console.error("Phase 2 Opportunity Flow FAILED");for(const f of failures)console.error(`- ${f}`);process.exit(1)}console.log("Phase 2 Opportunity Flow PASSED");
