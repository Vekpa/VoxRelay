import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/utils";
import { restoreKnowledgeVersionAction } from "../actions";
import { SubmitButton } from "../SupportForms";
import s from "../support.module.css";
import gs from "../group-learning.module.css";
export const dynamic="force-dynamic";

export default async function KnowledgeHistoryPage({searchParams}:{searchParams:Promise<{q?:string}>}){
 const session=await getSession(); if(!session?.clientId||session.role!=="CLIENT")redirect("/login");
 const q=((await searchParams).q||"").trim().slice(0,150);
 const items=await prisma.guestKnowledgeItem.findMany({where:{clientId:session.clientId},orderBy:{createdAt:"desc"}});
 const suggestions=await prisma.whatsAppKnowledgeSuggestion.findMany({where:{clientId:session.clientId,acceptedKnowledgeItemId:{not:null}},include:{group:{select:{name:true}}}});
 const source=new Map(suggestions.map(x=>[x.acceptedKnowledgeItemId!,x]));
 const roots=items.filter(x=>!x.supersedesKnowledgeItemId||!items.some(y=>y.id===x.supersedesKnowledgeItemId));
 const chains=roots.map(root=>{const chain=[root];let current=root;while(true){const next=items.find(x=>x.supersedesKnowledgeItemId===current.id);if(!next)break;chain.push(next);current=next}return chain.reverse()}).filter(chain=>!q||chain.some(x=>`${x.title} ${x.category||""} ${x.content}`.toLocaleLowerCase("hr").includes(q.toLocaleLowerCase("hr"))));
 return <div className={s.page}><Link href="/client/whatsapp?tab=knowledge">← Natrag na upute</Link><div className={s.intro}><h1 className={s.title}>Povijest promjena</h1><p>Pronađite staru ili aktivnu verziju i po potrebi je vratite.</p></div><form className={gs.knowledgeSearch}><input type="search" name="q" defaultValue={q} placeholder="Pretraži cijelu povijest…" aria-label="Pretraži povijest"/><button className={s.secondary} type="submit">Pretraži</button>{q&&<Link href="/client/whatsapp/knowledge-history">Očisti</Link>}</form>{chains.map(chain=><section className={s.panel} key={chain[0].id}><div className={s.knowledgeHeader}><h2>{chain[0].title}</h2>{chain[0].category&&<span className={gs.propertyBadge}>{chain[0].category}</span>}</div><div className={gs.timeline}>{chain.map((item,index)=>{const meta=source.get(item.id);return <article key={item.id} className={gs.version}><div className={s.knowledgeHeader}><div><strong>{index===0?"Najnovija verzija":`Starija verzija ${index}`}</strong>{item.category&&<small className={gs.versionCategory}>{item.category}</small>}</div><span className={`${s.badge} ${item.isActive?s.green:""}`}>{item.isActive?"Aktivno":item.expiredAt?"Isteklo":"Neaktivno"}</span></div><small>{formatDateTime(item.createdAt)}{meta?` · Grupa ${meta.group.name}`:" · Ručni unos"}</small><p className={s.pre}>{item.content}</p>{item.expiresAt&&<p>Vrijedi do: <strong>{formatDateTime(item.expiresAt)}</strong></p>}{!item.isActive&&!item.expiredAt&&<form action={restoreKnowledgeVersionAction.bind(null,item.id)}><SubmitButton secondary>Vrati ovu verziju</SubmitButton></form>}</article>})}</div></section>)}{!chains.length&&<div className={s.empty}><h2>Nema rezultata</h2><p>{q?"Pokušajte s drugim pojmom.":"Povijest će se pojaviti nakon dodavanja uputa."}</p></div>}</div>
}
