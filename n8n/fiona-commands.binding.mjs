// Bindings for n8n/build.mjs — maps each Code node to its pure module + thin n8n glue.
// The allow-list (#280): n8n variable ALLOWED_CHAT_IDS, else env ALLOWED_CHAT_IDS, else the TEST_CHAT_ID placeholder.
export const READ_ALLOW_LIST = `
const envAllowList = () => { try { return $env.ALLOWED_CHAT_IDS; } catch (e) { return undefined; } };
const chatAllowList = (typeof $vars !== 'undefined' && $vars && $vars.ALLOWED_CHAT_IDS) || envAllowList() || ALLOWED_CHAT_ID;
`;

export default {
  "Parse command & allow-list": {
    module: "lib/commands.mjs",
    adapter: READ_ALLOW_LIST + `
const input = $input.first().json || {};
const chatId = input.chatId ?? input.message?.chat?.id ?? null;
const text = input.text ?? input.message?.text ?? '';
const command = parseCommand(text);
const allowed = isAllowed(chatId, chatAllowList);
return [{ json: { chatId, allowed, command, handled: allowed && command !== null } }];
`,
  },
  "Format reply": {
    module: "lib/commands.mjs",
    adapter: `
const req = $('Parse command & allow-list').first().json;
const raw = $input.all().map((i) => i.json);
const cases = raw.length === 1 && Array.isArray(raw[0]?.cases) ? raw[0].cases : raw.filter((c) => c && c.id);
let text;
if (req.command.cmd === 'queue') text = formatQueue(cases);
else if (req.command.cmd === 'case') text = formatCase(cases, req.command.arg);
else text = formatHeld(cases);
return [{ json: { chatId: req.chatId, text } }];
`,
  },
};
