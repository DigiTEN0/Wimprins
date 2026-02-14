
import { Message, UserData } from "../types";
import { STOCK } from "../constants";

export async function laadVoorraad(): Promise<void> {
  try {
    // Gebruik AllOrigins voor betere stabiliteit met GET requests
    const proxy = "https://api.allorigins.win/raw?url=";
    const url = "https://wimprins.nl/vehicles.json?task=inventory&rid=10&world=all&page=1&limit=999";

    const response = await fetch(proxy + encodeURIComponent(url));
    if (!response.ok) throw new Error("Netwerk respons was niet ok");
    
    const data = await response.json();
    if (!data || !data.inventory) return;

    const parser = new DOMParser();
    const gevonden = data.inventory
      .map((html: string) => {
        const doc = parser.parseFromString(html, "text/html");
        const a = doc.querySelector("a");
        const href = a?.getAttribute("href") || "";
        if (!href || href.length < 5) return null;

        const titel = doc.querySelector("h2, h3")?.textContent?.trim() || "Exclusieve Auto";
        const brand = titel.split(" ")[0] || "";
        const model = titel.split(" ").slice(1).join(" ");

        const specs: Record<string, string> = {};
        doc.querySelectorAll('dt').forEach(dt => {
          const dd = dt.nextElementSibling;
          if (dd) specs[dt.textContent?.trim() || ''] = dd.textContent?.trim() || '';
        });

        const prijsMatch = (doc.body.textContent || "").match(/€\s*[\d\.,]+/);
        const prijs = prijsMatch ? prijsMatch[0].replace(/\s/g, "") : "Op aanvraag";
        
        const img = doc.querySelector("img");
        let imageUrl = img?.getAttribute('data-src') || img?.getAttribute('src') || "";
        if (imageUrl && !imageUrl.startsWith('http')) {
          imageUrl = "https://wimprins.nl" + (imageUrl.startsWith('/') ? '' : '/') + imageUrl;
        }

        return {
          id: href.split("-").pop() || Math.random().toString(),
          brand, model, year: parseInt(specs['Bouwjaar'] || "0"), price: prijs, 
          mileage: specs['KM-stand'] || "", power: "", fuel: "", color: specs['Kleur'] || "",
          displacement: "", cylinders: "",
          url: "https://wimprins.nl" + href,
          imageUrl, description: ""
        };
      })
      .filter(Boolean);

    STOCK.length = 0;
    STOCK.push(...gevonden);
    console.log("Voorraad geladen:", STOCK.length);
  } catch (e) {
    console.error("Fout bij laden voorraad:", e);
  }
}

export async function getChatResponse(userMessage: string, history: Message[], userData?: UserData): Promise<string> {
  const voorraadLijst = STOCK.slice(0, 80).map(a =>
    `ID: ${a.id} | ${a.brand} ${a.model} | Prijs: ${a.price} | Jaar: ${a.year}`
  ).join("\n");

  const SYSTEM_INSTRUCTION = `Je bent de Senior Verkoopadviseur bij Wim Prins in Nunspeet. 
  Klant: ${userData?.name || 'Gast'}.
  
  STIJL: Passievol, deskundig, kort en krachtig.
  
  BELANGRIJKE REGELS:
  1. Noem alleen auto's uit de voorraadlijst hieronder.
  2. Gebruik ALTIJD de code [CAR_IDS: id1, id2] om auto's visueel te tonen.
  3. Nodig de klant uit voor een espresso in onze showroom (Galvaniweg 1, Nunspeet).

  VOORRAAD:
  ${voorraadLijst}`;

  const contents = [
    ...history.filter(m => m.id !== '1').map(m => ({ 
      role: m.role === 'user' ? 'user' : 'model', 
      parts: [{ text: m.text }] 
    })),
    { role: 'user', parts: [{ text: userMessage }] }
  ];

  try {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents, systemInstruction: SYSTEM_INSTRUCTION })
    });

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.error || 'Server error');
    }

    const data = await response.json();
    return data.text || "Ik kan u op dit moment niet verder helpen.";
  } catch (err: any) {
    console.error("Chat API Error:", err);
    return `Excuses, er is een technische storing: ${err.message}. Neem contact op met de showroom.`;
  }
}
