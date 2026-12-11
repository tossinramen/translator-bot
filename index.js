import 'dotenv/config';
import {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
} from 'discord.js';
import translate from 'google-translate-api-x';

const { DISCORD_TOKEN, CLIENT_ID, GUILD_ID } = process.env;

// Languages offered by /translate. Add more here later (e.g. { name: 'Japanese', code: 'ja' }).
const LANGUAGES = {
  korean: { name: 'Korean', code: 'ko', script: /[ᄀ-ᇿ㄰-㆏가-힯]/ },
};

// channelId -> { ownerId, lang }
// Translation is switched on per channel, by the person who ran /translate.
const activeChannels = new Map();

const command = new SlashCommandBuilder()
  .setName('translate')
  .setDescription('Toggle auto-translation in this channel on or off')
  .addStringOption((opt) =>
    opt
      .setName('language')
      .setDescription('Language to translate your messages into')
      .setRequired(true)
      .addChoices(...Object.entries(LANGUAGES).map(([value, l]) => ({ name: l.name, value }))),
  );

// Register the slash command on your test server (shows up instantly).
async function registerCommands() {
  const rest = new REST().setToken(DISCORD_TOKEN);
  await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), {
    body: [command.toJSON()],
  });
  console.log('Registered /translate on server', GUILD_ID);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent, // must also be enabled in the Developer Portal
  ],
});

client.once('clientReady', (c) => {
  console.log(`Logged in as ${c.user.tag}`);
});

client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== 'translate') return;

  const key = interaction.options.getString('language');
  const lang = LANGUAGES[key];
  const current = activeChannels.get(interaction.channelId);

  // Same language already on -> turn it off. Otherwise turn it on (or switch language).
  if (current && current.lang === key) {
    activeChannels.delete(interaction.channelId);
    await interaction.reply(`🔴 Translation **off** in this channel.`);
  } else {
    activeChannels.set(interaction.channelId, { ownerId: interaction.user.id, lang: key });
    await interaction.reply(
      `🟢 Translation **on**: <@${interaction.user.id}>'s English → ${lang.name}, ` +
        `everyone's ${lang.name} → English. Run \`/translate ${key}\` again to turn it off.`,
    );
  }
});

client.on('messageCreate', async (message) => {
  if (message.author.bot || !message.content.trim()) return;

  const session = activeChannels.get(message.channelId);
  if (!session) return;

  const lang = LANGUAGES[session.lang];
  const isTargetLanguage = lang.script.test(message.content);

  let to;
  if (isTargetLanguage) {
    to = 'en'; // anyone writing Korean -> English
  } else if (message.author.id === session.ownerId) {
    to = lang.code; // you writing English -> Korean
  } else {
    return; // someone else writing English: nothing to do
  }

  try {
    const result = await translate(message.content, { to, autoCorrect: false });
    const text = result.text?.trim();
    if (!text || text === message.content.trim()) return;

    await message.reply({
      content: `🌐 ${text}`,
      allowedMentions: { repliedUser: false, parse: [] }, // don't ping anyone
    });
  } catch (err) {
    console.error('Translation failed:', err.message);
  }
});

if (!DISCORD_TOKEN || !CLIENT_ID || !GUILD_ID || DISCORD_TOKEN.startsWith('paste_')) {
  console.error('Fill in DISCORD_TOKEN, CLIENT_ID and GUILD_ID in the .env file first.');
  process.exit(1);
}

await registerCommands();
await client.login(DISCORD_TOKEN);
