import {identify} from "../lib/account.js";
export async function onRequest(ctx){
 const path=new URL(ctx.request.url).pathname;
 if(['/diary','/diary/','/diary.html'].includes(path)&&(!ctx.env.DB||!await identify(ctx.env.DB,ctx.request)))return Response.redirect(new URL("/",ctx.request.url),302);
 const original=await ctx.next(); const response=new Response(original.body,original); response.headers.set("Cache-Control","no-store"); response.headers.set("Referrer-Policy","no-referrer");
 response.headers.set("Content-Security-Policy","default-src 'self'; script-src 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'");
 return response;
}
