"use client";

import { useEffect, useState } from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Check, Copy } from "lucide-react";
import { FEATURES } from "@/lib/features";
import { api } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

interface ClinicOption {
  slug: string;
  name: string;
}

export default function EmbedDemoPage() {
  if (!FEATURES.embedDemo) notFound();

  const [clinics, setClinics] = useState<ClinicOption[]>([]);
  const [slug, setSlug] = useState("");
  const [copiedMode, setCopiedMode] = useState<string | null>(null);
  const [origin, setOrigin] = useState("http://localhost:3000");

  useEffect(() => {
    setOrigin(window.location.origin);
    api<{ clinics: ClinicOption[] }>("/api/public/demo-clinics")
      .then((d) => {
        setClinics(d.clinics ?? []);
        if (d.clinics?.length) setSlug(d.clinics[0].slug);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!slug) return;
    const inlineHost = document.getElementById("kivi-inline-host");
    if (!inlineHost) return;
    inlineHost.innerHTML = "";
    document.querySelectorAll("[data-kivi-demo-script]").forEach((el) => el.remove());
    document.querySelectorAll('button[aria-label="Book Online"]').forEach((el) => el.remove());

    const makeScript = (attrs: Record<string, string>) => {
      const script = document.createElement("script");
      script.src = `${origin}/embed.js`;
      script.async = true;
      script.setAttribute("data-kivi-demo-script", "1");
      script.setAttribute("data-clinic", slug);
      for (const [k, v] of Object.entries(attrs)) script.setAttribute(k, v);
      return script;
    };

    inlineHost.appendChild(makeScript({ "data-mode": "inline", "data-target": "#kivi-inline-host" }));
    document.body.appendChild(makeScript({ "data-mode": "popup", "data-target": "[data-kivi-demo-popup]" }));
    document.body.appendChild(makeScript({ "data-mode": "button", "data-button-text": "Book Online", "data-color": "#0D4F4B" }));

    return () => {
      document.querySelectorAll("[data-kivi-demo-script]").forEach((el) => el.remove());
      document.querySelectorAll('button[aria-label="Book Online"]').forEach((el) => el.remove());
    };
  }, [slug, origin]);

  const inlineSnippet = `<div id="kivi-booking"></div>\n<script src="${origin}/embed.js" data-clinic="${slug || "your-clinic-slug"}" data-mode="inline" data-target="#kivi-booking" async></script>`;
  const popupSnippet = `<button type="button" data-kivi-open>Book Appointment</button>\n<script src="${origin}/embed.js" data-clinic="${slug || "your-clinic-slug"}" data-mode="popup" data-target="[data-kivi-open]" async></script>`;
  const buttonSnippet = `<script src="${origin}/embed.js" data-clinic="${slug || "your-clinic-slug"}" data-mode="button" data-button-text="Book Online" data-color="#0D4F4B" async></script>`;

  async function copy(label: string, text: string) {
    await navigator.clipboard.writeText(text).catch(() => undefined);
    setCopiedMode(label);
    setTimeout(() => setCopiedMode(null), 1500);
  }

  return (
    <div className="min-h-screen bg-[#F7F6F2] text-[#1A2B2A]">
      <div className="bg-[#0B2E2B] px-4 py-2 text-center text-xs text-slate-200">
        Internal non-production embed test harness (/embed-demo).{" "}
        <Link href="/" className="underline text-white">
          Home
        </Link>
      </div>

      <main id="main" className="mx-auto max-w-5xl space-y-6 px-4 py-8">
        <Card className="border-[#E2E5E1]">
          <CardHeader>
            <CardTitle>Embed Widget Test Harness</CardTitle>
            <CardDescription>Select or enter a live clinic slug from your database to test /embed.js and /widget/[slug].</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-3">
            {clinics.length > 0 && (
              <select
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                className="h-9 rounded-md border border-input bg-background px-3 text-sm"
              >
                {clinics.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.name} ({c.slug})
                  </option>
                ))}
              </select>
            )}
            <Input
              className="max-w-xs"
              placeholder="Or type clinic slug..."
              value={slug}
              onChange={(e) => setSlug(e.target.value.trim().toLowerCase())}
            />
            {slug && (
              <>
                <Button type="button" data-kivi-demo-popup size="sm" className="bg-[#0D4F4B] hover:bg-[#0B2E2B]">
                  Test Popup Modal
                </Button>
                <Button asChild variant="outline" size="sm">
                  <Link href={`/book/${slug}`} target="_blank">
                    Open /book/{slug}
                  </Link>
                </Button>
              </>
            )}
          </CardContent>
        </Card>

        <div className="grid gap-4 md:grid-cols-3">
          {[
            { id: "inline", title: "Inline mode", code: inlineSnippet },
            { id: "popup", title: "Popup trigger mode", code: popupSnippet },
            { id: "button", title: "Floating button mode", code: buttonSnippet },
          ].map((item) => (
            <Card key={item.id} className="border-[#E2E5E1]">
              <CardHeader className="flex flex-row items-center justify-between py-3">
                <CardTitle className="text-sm">{item.title}</CardTitle>
                <Button size="sm" variant="ghost" onClick={() => copy(item.id, item.code)}>
                  {copiedMode === item.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                </Button>
              </CardHeader>
              <CardContent>
                <pre className="overflow-x-auto rounded bg-muted p-2.5 text-[11px]">{item.code}</pre>
              </CardContent>
            </Card>
          ))}
        </div>

        <Card className="border-[#E2E5E1]">
          <CardHeader>
            <CardTitle className="text-base">Live inline preview</CardTitle>
          </CardHeader>
          <CardContent>
            <div id="kivi-inline-host" className="min-h-[300px] rounded-md border bg-white p-2">
              {!slug && <p className="p-6 text-sm text-muted-foreground">No active clinics in database yet. Register one from Super Admin first.</p>}
            </div>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
