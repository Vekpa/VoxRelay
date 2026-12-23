import Link from "next/link";
import s from "./support.module.css";
import gs from "./group-learning.module.css";

export function WhatsAppOverview({ reviewCount, pendingKnowledge, connectionStatus, expiringSoon, activeKnowledge, uncategorized, usedTokens, tokenLimit, onboarding }: { reviewCount:number; pendingKnowledge:number; connectionStatus:string; expiringSoon:number; activeKnowledge:number; uncategorized:number; usedTokens:number; tokenLimit:number; onboarding:{group:boolean;person:boolean;property:boolean} }) {
 const steps=[onboarding.group,onboarding.person,onboarding.property]; const done=steps.filter(Boolean).length;
 return <><div className={gs.overviewGrid}><Link href="/client/whatsapp?tab=conversations&filter=review"><strong>{reviewCount}</strong><span>čeka vaš odgovor</span></Link><Link href="/client/whatsapp?tab=group-learning"><strong>{pendingKnowledge}</strong><span>novih prijedloga</span></Link><Link href="/client/whatsapp?tab=knowledge"><strong>{activeKnowledge}</strong><span>aktivnih uputa</span></Link><div><strong>{connectionStatus==="CONNECTED"?"U redu":"Problem"}</strong><span>WhatsApp veza</span></div></div>
 {(done<3||expiringSoon>0||uncategorized>0)&&<section className={s.panel}><h2>Što treba provjeriti</h2>{done<3&&<p>Početno postavljanje: {done}/3 završeno. {!onboarding.group&&"Uključite grupu. "}{!onboarding.person&&"Odaberite pouzdanu osobu. "}{!onboarding.property&&"Dodijelite apartman grupi."}</p>}{expiringSoon>0&&<p>{expiringSoon} privremenih uputa istječe unutar 24 sata.</p>}{uncategorized>0&&<p>{uncategorized} aktivnih uputa nema apartman ili kategoriju.</p>}</section>}
 <details className={s.panel}><summary>Mjesečna AI potrošnja</summary><p>{usedTokens.toLocaleString("hr-HR")} od {tokenLimit.toLocaleString("hr-HR")} tokena ({Math.min(100,Math.round(usedTokens/tokenLimit*100))}%).</p></details></>;
}
