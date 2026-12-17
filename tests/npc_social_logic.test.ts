import test from "node:test";
import assert from "node:assert/strict";
import { buildNpcReply, relationshipDelta } from "../src/npc_social_logic.js";

const base={
 npcName:"Nyx",role:"Analyste",temperament:"Froide, méthodique",category:"cyber",
 choice:"share" as const,mode:"talk" as const,turn:0,worldClass:"underworld",
 districtName:"Black Alley",playerReputation:10,charisma:10,negotiation:10,
 leadership:10,streetSmarts:10,influence:50,trust:0,respect:0,affinity:0,fear:0,memories:[]
};

test("une attitude coopérative construit confiance et respect",()=>{
 const d=relationshipDelta("help","Froide, méthodique");
 assert.equal(d.trust,4);
 assert.equal(d.respect,3);
});

test("une confrontation avec un NPC méfiant augmente la tension",()=>{
 const d=relationshipDelta("challenge","Froid et méfiant");
 assert.equal(d.trust,-3);
 assert.equal(d.fear,2);
});

test("une réponse intègre le monde du joueur et le quartier",()=>{
 const reply=buildNpcReply(base);
 assert.match(reply,/réseaux de l'ombre/);
 assert.match(reply,/Black Alley/);
});

test("les souvenirs et les relations influencent les répliques",()=>{
 const reply=buildNpcReply({...base,turn:2,trust:30,affinity:40,memories:["Tu as tenu ta promesse."]});
 assert.match(reply,/actes précédents|oublié/i);
 assert.match(reply,/apprécier nos échanges/);
});
