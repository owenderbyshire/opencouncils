/** Every council and park in the planning guide, for the list to choose from beside one's figures. */
import { planningPlaces } from "@/data/planning-guide";
import { placeGroups } from "@/lib/planning-pages";
import { KEEP } from "../keep";

export const GET = async (): Promise<Response> => Response.json(placeGroups(await planningPlaces()), { headers: { "x-robots-tag": "noindex", "cache-control": KEEP } });
