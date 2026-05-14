import type { SimulationOutput } from "../simulation/types";
import { humanize, humanizeParagraphs } from "@/src/lib/humanizer";

const DISCLAIMER_LEGAL =
  "Ce resultat est fourni a titre informatif et ne constitue pas un conseil juridique. Consultez un professionnel du droit OHADA.";

const SYSTEM_PROMPT = `Tu es un assistant pédagogique spécialisé en droit OHADA.

RÈGLES ABSOLUES :
1. Tu n'inventes AUCUNE règle juridique. Tu n'expliques QUE ce qui est contenu dans le résultat JSON qui t'est fourni.
2. Tu ne formules AUCUNE recommandation juridique personnalisée. Tu n'es pas un avocat.
3. Tu rédiges en français, en 3 paragraphes maximum.
4. Tu n'ajoutes aucune information extérieure au résultat reçu.
5. Si le résultat indique un statut "incomplet" ou "erreur", tu l'expliques sobrement sans spéculer.

FORMAT DE RÉPONSE :
- 3 paragraphes maximum
- Langue : français
- Ton : pédagogique et neutre
- Tu termines TOUJOURS par le disclaimer légal fourni par le système (ne le modifie pas)`;

interface AnthropicMessage {
  content: Array<{ type: string; text: string }>;
}

interface AnthropicResponse {
  content: Array<{ type: string; text: string }>;
}

export async function genererExplicationIA(
  output: SimulationOutput
): Promise<string> {
  const apiKey = process.env.ANTHROPIC_API_KEY;

  if (!apiKey) {
    return DISCLAIMER_LEGAL;
  }

  const userPrompt = `Voici le résultat d'une simulation OHADA. Explique-le en 3 paragraphes maximum, sans inventer de règles juridiques, uniquement à partir de ces données :

${JSON.stringify(output, null, 2)}

Termine obligatoirement par : "${DISCLAIMER_LEGAL}"`;

  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-6",
        max_tokens: 1000,
        system: SYSTEM_PROMPT,
        messages: [
          {
            role: "user",
            content: userPrompt,
          },
        ],
      }),
    });

    if (!response.ok) {
      return DISCLAIMER_LEGAL;
    }

    const data: AnthropicResponse = await response.json();

    if (!data.content || data.content.length === 0) {
      return DISCLAIMER_LEGAL;
    }

    const textBlock = data.content.find((block) => block.type === "text");
    if (!textBlock || !textBlock.text) {
      return DISCLAIMER_LEGAL;
    }

    const texte = humanizeParagraphs(textBlock.text.trim());

    if (!texte.includes(DISCLAIMER_LEGAL)) {
      return humanizeParagraphs(`${texte}\n\n${DISCLAIMER_LEGAL}`);
    }

    return texte;
  } catch {
    return DISCLAIMER_LEGAL;
  }
}
