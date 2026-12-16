import test from "node:test";
import assert from "node:assert/strict";
import { buildNpcReply, classifyDialogueIntent, dialogueVariantCapacity } from "../src/dialogue_engine.js";

const profile={name:"Mara",role:"Habitante",category:"resident",temperament:"chaleureux",influence:20,playerReputation:30,charisma:40,negotiation:25,affinity:10};

test("classifies common conversation intents",()=>{
 assert.equal(classifyDialogueIntent("Bonjour, je cherche un emploi").intent,"greeting");
 assert.equal(classifyDialogueIntent("Je veux parler d'un contrat").intent,"business");
 assert.equal(classifyDialogueIntent("Merci et au revoir").intent,"farewell");
 assert.equal(classifyDialogueIntent("Tu me menaces ?").intent,"threat");
});

test("NPC dialogue is varied, contextual and bounded",()=>{
 const a=buildNpcReply(profile,"Bonjour, comment vas-tu ?",1);
 const b=buildNpcReply({...profile,category:"underworld",temperament:"hostile"},"Tu me menaces ?",2);
 assert.ok(a.text.length>40);
 assert.equal(a.intent,"greeting");
 assert.ok(b.text.length>40);
 assert.equal(b.intent,"threat");
 assert.ok(a.affinityDelta>=0);
 assert.ok(b.affinityDelta<0);
});

test("dialogue phrase banks provide at least one million combinations",()=>{
 assert.ok(dialogueVariantCapacity()>=1_000_000);
});
