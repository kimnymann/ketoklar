import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';
import { DatabaseSync } from 'node:sqlite';

const source=readFileSync(new URL('../src/index.ts',import.meta.url),'utf8');

test('scheduled handler no longer calls routine reserve mail functions',()=>{
 assert.doesNotMatch(source,/warnLow(?:Recipe|Article)Reserve/);
 assert.match(source,/prepareRecipeReserve\(env\)/);
 assert.match(source,/prepareArticleReserve\(env\)/);
});
async function publish(track){
 const emails=[];
 const fn=runInNewContext(stripTypeScriptTypes(source.slice(source.indexOf('async function runPublishing('),source.indexOf('async function sendPublisherAlert(')))+'\nrunPublishing',{
  danishClock:()=>({day:'2026-12-21'}), ARTICLES_PER_MONDAY:1, ANECDOTES_PER_THURSDAY:1,
  publishArticleTrack:async()=>track, sendPublisherAlert:async(...args)=>emails.push(args),
  console:{log(){}},
 });
 const env={DB:{prepare(){return{bind(){return this;},async run(){return{meta:{changes:1}};}};}}};
 await fn(env); return emails;
}
test('successful editorial publication with a low queue sends no mail',async()=>{
 assert.equal((await publish({published:['test'],queueRemaining:0,warning:'Artikelkøen har kun 0 udgivelser tilbage.',imageWarnings:[]})).length,0);
});
test('failed editorial publication still sends an alert',async()=>{
 assert.equal((await publish({published:[],queueRemaining:0,warning:'Artikelkøen er tom',imageWarnings:[]})).length,1);
});
test('article selection holds future scheduled posts and prioritizes due posts',()=>{
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE articles(id INTEGER,slug TEXT,title TEXT,category TEXT,excerpt TEXT,body TEXT,status TEXT,published_at TEXT,created_at TEXT);");
 db.exec(readFileSync(new URL('../../../migrations/0014_content_publication_schedule.sql',import.meta.url),'utf8'));
 db.exec("INSERT INTO articles VALUES (1,'one','One','livsstil','','','godkendt',NULL,'2026-09-01'),(2,'two','Two','livsstil','','','godkendt',NULL,'2026-09-02'),(3,'three','Three','livsstil','','','godkendt',NULL,'2026-09-03'); INSERT INTO content_publication_schedule VALUES ('article',1,'2026-12-22'),('article',3,'2026-12-21');");
 const fn=source.slice(source.indexOf('async function publishArticleTrack('),source.indexOf('async function runPublishing('));
 const sql=fn.match(/`(SELECT id, slug, title, category, excerpt, body FROM articles[\s\S]*?)`/)[1].replace('${where}',"category IN ('videnskab','livsstil')");
 assert.deepEqual(db.prepare(sql).all('2026-12-21').map(r=>r.id),[3,2]);
 db.close();
});
