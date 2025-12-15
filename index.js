const {
  Client,
  GatewayIntentBits,
  Partials,
  Events,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  PermissionsBitField,
  ChannelType,
  StringSelectMenuBuilder,
  SlashCommandBuilder,
} = require("discord.js");
const fs = require("fs");
require("dotenv").config();

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
  partials: [Partials.Channel],
});

// ===== SETTINGS =====
const STAFF_ROLES = [
  "1440456853640450118",
  "1440456853615022265",
  "1440456853594177605",
  "1440456853594177604",
];
const SHIFT_ADMIN_ROLE = "1440840036714156074";
const STAFF_ROLE_ID = "1440840036714156074";
const TICKET_CATEGORY_ID = "1440456854382579747";
const SHIFT_LOG_CHANNEL_ID = "1442623749592715545";
const TICKET_LOG_CHANNEL_ID = "1440456855267573779";
const LEADERBOARD_CHANNEL_ID = "1440456855267573779"; // channel where leaderboard is pinned

const SHIFT_FILE = "./shifts.json";
const ACCOLADES_FILE = "./accolades.json";

// Load Shifts & Accolades
let shiftLogs = fs.existsSync(SHIFT_FILE)
  ? JSON.parse(fs.readFileSync(SHIFT_FILE))
  : [];
let accolades = fs.existsSync(ACCOLADES_FILE)
  ? JSON.parse(fs.readFileSync(ACCOLADES_FILE))
  : {};

// ===== UTILITIES =====
function saveShifts() {
  fs.writeFileSync(SHIFT_FILE, JSON.stringify(shiftLogs, null, 2));
}

function saveAccolades() {
  fs.writeFileSync(ACCOLADES_FILE, JSON.stringify(accolades, null, 2));
}

function formatShiftTime(ms) {
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${hours}h ${minutes}m ${seconds}s`;
}

// ===== TICKET COOLDOWN =====
const ticketCooldowns = new Map(); // userID => timestamp

// ===== FUNCTIONS =====
async function sendTicketPanel(member, channel) {
  const now = Date.now();
  const cooldown = 60 * 1000; // 1 minute
  if (ticketCooldowns.has(member.id) && now - ticketCooldowns.get(member.id) < cooldown) {
    return member.send("❌ You must wait 1 minute before opening another ticket.").catch(() => {});
  }
  ticketCooldowns.set(member.id, now);

  if (!member.roles.cache.some(r => STAFF_ROLES.includes(r.id))) {
    return channel.send("❌ You do not have permission to send the ticket panel.");
  }

  const embed = new EmbedBuilder()
    .setDescription(
`### > __Department Support Tickets__
➜ Welcome to the support side of the emergency services server! Here, you can find all of the support you need. Simply click the button below to open a ticket!

> Department Fastpass 
In this ticket, you can fastpass to the department of your choice! The format can be found in the ticket.

> Department Report
In this ticket, you can report a department member. Provide as much proof as possible.

> Department Support
In this ticket, you can ask any question that you have and a staff member will assist you.

**NOTE**: Please do not open a ticket repeatedly. If you are reporting a HC of the ESS, please contact the ESS Director+.`
    )
    .setColor(0x000000);

  const menu = new StringSelectMenuBuilder()
    .setCustomId("ticket_select")
    .setPlaceholder("Select a ticket type")
    .addOptions([
      { label: "Department Fastpass", value: "fastpass", description: "Fastpass to a department", emoji: "⚡" },
      { label: "Department Report", value: "report", description: "Report a department member", emoji: "📄" },
      { label: "Department Support", value: "support", description: "Ask a question or get help", emoji: "❓" },
    ]);

  await channel.send({
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(menu)],
  });
}

// ===== SHIFT PANEL FUNCTION (SLASH ONLY) =====
async function sendShiftPanel(interaction, user) {
  const lastShift = shiftLogs.filter((s) => s.userId === user.id).slice(-1)[0];
  let startTime = lastShift?.startTime ? `<t:${Math.floor(new Date(lastShift.startTime).getTime() / 1000)}:F>` : "N/A";
  let endTime = lastShift?.endTime ? `<t:${Math.floor(new Date(lastShift.endTime).getTime() / 1000)}:F>` : "N/A";
  let duration =
    lastShift?.endTime && lastShift?.startTime
      ? formatShiftTime(new Date(lastShift.endTime) - new Date(lastShift.startTime))
      : "0h 0m 0s";
  const completedShifts = shiftLogs.filter(
    (s) => s.userId === user.id && s.status === "ended"
  );
  const totalTime = completedShifts.reduce(
    (a, b) => a + (b.endTime ? new Date(b.endTime) - new Date(b.startTime) : 0),
    0
  );

  const embed = new EmbedBuilder()
    .setTitle(`${user.tag}'s Shift Panel`)
    .setDescription(
      `> **This Shift**\nPatrol Start: ${startTime}\nPatrol End: ${endTime}\nPatrol Duration: ${duration}\n\n> **Total Shift Statistics**\nTotal Shifts: ${completedShifts.length}\nTotal Shift Hours: ${formatShiftTime(totalTime)}`
    )
    .setColor(0x000000)
    .setFooter({ text: `Shift Panel: ${user.id}` });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("start_shift")
      .setLabel("Start")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId("pause_shift")
      .setLabel("Pause")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("end_shift")
      .setLabel("End")
      .setStyle(ButtonStyle.Danger)
  );

  return interaction.reply({ embeds: [embed], components: [row], ephemeral: false });
}

// ===== SHIFT ADMIN FUNCTION (SLASH) =====
async function sendShiftAdmin(interaction, user) {
  const guild = interaction.guild;
  if (!interaction.member.roles.cache.has(SHIFT_ADMIN_ROLE))
    return interaction.reply({ content: "❌ No permission.", ephemeral: true });

  if (user) {
    const logs =
      shiftLogs
        .filter((s) => s.userId === user.id)
        .map((s) => {
          const start = s.startTime ? `<t:${Math.floor(new Date(s.startTime).getTime() / 1000)}:F>` : "N/A";
          const end = s.endTime ? `<t:${Math.floor(new Date(s.endTime).getTime() / 1000)}:F>` : "N/A";
          const duration =
            s.startTime && s.endTime
              ? formatShiftTime(new Date(s.endTime) - new Date(s.startTime))
              : "N/A";
          return `• ${s.status.toUpperCase()}: ${start} → ${end} (${duration})`;
        })
        .join("\n") || "No shifts found.";

    const embed = new EmbedBuilder()
      .setTitle(`📝 ${user.tag}'s Shifts`)
      .setDescription(logs)
      .setColor(0x000000);
    return interaction.reply({ embeds: [embed], ephemeral: false });
  } else {
    const totals = {};
    shiftLogs.forEach((s) => {
      if (s.status !== "ended") return;
      if (!totals[s.userTag]) totals[s.userTag] = 0;
      totals[s.userTag] += (new Date(s.endTime) - new Date(s.startTime)) / 1000;
    });

    const leaderboard = Object.entries(totals)
      .sort((a, b) => b[1] - a[1])
      .map(([user, sec], i) => `${i + 1}. ${user} — ${Math.floor(sec / 3600)}h ${Math.floor((sec % 3600) / 60)}m`)
      .join("\n");

    const embed = new EmbedBuilder()
      .setTitle("📝 Shift Leaderboard")
      .setDescription(leaderboard || "No completed shifts yet.")
      .setColor(0x000000);

    const lbChannel = guild.channels.cache.get(LEADERBOARD_CHANNEL_ID);
    if (lbChannel) {
      const pinned = await lbChannel.messages.fetchPinned();
      let pinMsg = pinned.first();
      if (pinMsg) {
        await pinMsg.edit({ embeds: [embed] });
      } else {
        await lbChannel.send({ embeds: [embed] }).then(msg => msg.pin());
      }
    }

    return interaction.reply({ embeds: [embed], ephemeral: false });
  }
}

// ===== PREFIX COMMANDS =====
client.on("messageCreate", async (message) => {
  if (message.author.bot) return;

  const prefix = "!";
  if (!message.content.startsWith(prefix)) return;

  const args = message.content.slice(prefix.length).trim().split(/ +/);
  const command = args.shift().toLowerCase();

  if (command === "ticketpanel") await sendTicketPanel(message.member, message.channel);

  if (command === "shiftping") {
    if (!message.member.roles.cache.some(r => STAFF_ROLES.includes(r.id)))
      return message.reply({ content: "❌ You do not have permission to send a shift ping.", ephemeral: true });

    await message.channel.send(
`<@&1440456853615022265>
<@&1440456853640450118>
<@&1440456853594177605>
<@&1440456853594177604>
A session is starting up in GVRPE! Go react and join the session as a department member!`
    );
  }
});

// ===== SLASH COMMAND REGISTRATION =====
client.once(Events.ClientReady, async () => {
  console.log(`✅ Logged in as ${client.user.tag}`);
  client.user.setPresence({
    activities: [{ name: "Managing GVRPE Emergency Services Server", type: 3 }],
    status: "online",
  });

  const guildId = process.env.GUILD_ID;
  const commands = [
    new SlashCommandBuilder().setName("shiftpanel").setDescription("Open your shift panel"),
    new SlashCommandBuilder()
      .setName("shiftadmin")
      .setDescription("View or manage shift logs")
      .addUserOption(o => o.setName("user").setDescription("User to view shifts").setRequired(false)),
    new SlashCommandBuilder()
      .setName("accolade")
      .setDescription("View or add accolades")
      .addUserOption(o => o.setName("user").setDescription("User").setRequired(false))
      .addStringOption(o => o.setName("add").setDescription("Add accolade (admin only)").setRequired(false)),
  ].map(c => c.toJSON());

  await client.application.commands.set(commands, guildId);
});

// ===== INTERACTIONS =====
client.on(Events.InteractionCreate, async (interaction) => {
  const guild = interaction.guild;

  // SHIFT PANEL (slash)
  if (interaction.isChatInputCommand() && interaction.commandName === "shiftpanel") {
    if (!interaction.member.roles.cache.some(r => STAFF_ROLES.includes(r.id)))
      return interaction.reply({ content: "❌ You do not have permission.", ephemeral: true });
    await sendShiftPanel(interaction, interaction.user);
  }

  // SHIFT ADMIN (slash)
  if (interaction.isChatInputCommand() && interaction.commandName === "shiftadmin") {
    const user = interaction.options.getUser("user");
    await sendShiftAdmin(interaction, user);
  }

  // ACCOLADES (slash)
  if (interaction.isChatInputCommand() && interaction.commandName === "accolade") {
    const user = interaction.options.getUser("user") || interaction.user;
    const add = interaction.options.getString("add");

    if (add) {
      if (!interaction.member.roles.cache.has(SHIFT_ADMIN_ROLE))
        return interaction.reply({ content: "❌ Only admins can add accolades.", ephemeral: true });
      if (!STAFF_ROLES.slice(0,2).some(r => guild.members.cache.get(user.id)?.roles.cache.has(r))) 
        return interaction.reply({ content: "❌ This user cannot have accolades.", ephemeral:true });
      if (!accolades[user.id]) accolades[user.id] = [];
      accolades[user.id].push(add);
      saveAccolades();
      return interaction.reply({ content: `✅ Added accolade "${add}" to ${user.tag}.`, ephemeral:true });
    } else {
      const list = accolades[user.id]?.map(a => `• ${a}`).join("\n") || "No accolades.";
      return interaction.reply({ embeds: [new EmbedBuilder().setTitle(`${user.tag}'s Accolades`).setDescription(list).setColor(0x000000)], ephemeral:false });
    }
  }

  // SHIFT BUTTONS
  if (interaction.isButton() && ["start_shift","pause_shift","end_shift"].includes(interaction.customId)) {
    if (!interaction.member.roles.cache.some(r => STAFF_ROLES.includes(r.id)))
      return interaction.reply({ content:"❌ You do not have permission to log shifts.", ephemeral:true });

    const logChannel = guild.channels.cache.get(SHIFT_LOG_CHANNEL_ID);
    if (!logChannel) return interaction.reply({ content:"❌ Shift log channel not found!", ephemeral:true });

    let lastShift = shiftLogs.filter(s => s.userId === interaction.user.id).slice(-1)[0];

    if(interaction.customId === "start_shift") {
      shiftLogs.push({ userId:interaction.user.id, userTag:interaction.user.tag, startTime:new Date(), status:"started" });
      saveShifts();
      await logChannel.send({ embeds:[new EmbedBuilder().setTitle("🟢 Shift Started").setDescription(`${interaction.user} has started their shift.`).setColor(0x000000)] });
      return interaction.reply({ content:"✅ Shift started.", ephemeral:false });
    }
    if(interaction.customId === "pause_shift") {
      if(!lastShift || lastShift.status!=="started") return interaction.reply({ content:"❌ No active shift to pause.", ephemeral:true });
      lastShift.status = "paused"; saveShifts();
      await logChannel.send({ embeds:[new EmbedBuilder().setTitle("🟡 Shift Paused").setDescription(`${interaction.user} has paused their shift.`).setColor(0x000000)] });
      return interaction.reply({ content:"✅ Shift paused.", ephemeral:false });
    }
    if(interaction.customId === "end_shift") {
      if(!lastShift || (lastShift.status!=="started" && lastShift.status!=="paused")) return interaction.reply({ content:"❌ No active shift to end.", ephemeral:true });
      lastShift.status="ended"; lastShift.endTime=new Date(); saveShifts();
      await logChannel.send({ embeds:[new EmbedBuilder().setTitle("🔴 Shift Ended").setDescription(`${interaction.user} has ended their shift.`).setColor(0xff0000)] });
      return interaction.reply({ content:"✅ Shift ended.", ephemeral:false });
    }
  }

  // TICKET SELECT
  if (interaction.isStringSelectMenu() && interaction.customId === "ticket_select") {
    const type = interaction.values[0];
    const existing = guild.channels.cache.find(c => c.name.endsWith(`-${interaction.user.username.toLowerCase()}`));
    if (existing) return interaction.reply({ content: "❌ You already have an open ticket.", ephemeral: true });

    const namePrefix = type.toLowerCase(); // fastpass, report, support
    const channelName = `${namePrefix}-${interaction.user.username.toLowerCase()}`;
    
    const channel = await guild.channels.create({
      name: channelName,
      type: ChannelType.GuildText,
      parent: TICKET_CATEGORY_ID,
      permissionOverwrites: [
        { id: guild.roles.everyone, deny: [PermissionsBitField.Flags.ViewChannel] },
        { id: interaction.user.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory] },
        { id: STAFF_ROLE_ID, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory] },
      ],
    });

    const description = type === "fastpass" ? `In this ticket, you can fastpass to any department of your choice as long as you have previous experience. Please follow the format below:\n\nServer:\nMembercount:\nAge:\nProof:\n\nPlease be patient! Our ESS High Command may be busy handling other tickets or anything department wise.` :
                        type === "report" ? `Report a member of any department. Provide as much evidence as possible! Also, please be patient! Our ESS High Command may be busy handling other tickets or anything department wise.` :
                        type === "support" ? `You can ask us any question regarding departments. Anything that is not department related will result in your ticket not being read and closed. Please be patient! Our ESS High Command may be busy handling other tickets or anything department wise.` :

    await channel.send({ content: `<@&${STAFF_ROLE_ID}>`, embeds:[new EmbedBuilder().setTitle("🎟 Ticket Opened").setDescription(description).setColor(0x000000)], components:[new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("close_ticket").setLabel("Close Ticket").setStyle(ButtonStyle.Danger))] });

    // Store opener info
    channel.ticketOpener = interaction.user.id;

    await interaction.reply({ content: `✅ Ticket created: ${channel}`, ephemeral: true });
  }

  // TICKET CLOSE
  if (interaction.isButton() && interaction.customId === "close_ticket") {
    await interaction.reply({ content: "🔒 Closing ticket...", ephemeral: true });
    const channel = interaction.channel;
    const logChannel = guild.channels.cache.get(TICKET_LOG_CHANNEL_ID);

    const messages = await channel.messages.fetch({ limit: 100 });
    const sorted = messages.sort((a,b) => a.createdTimestamp - b.createdTimestamp);

    const transcriptLines = sorted.map(m => {
      let line = `[<t:${Math.floor(m.createdTimestamp/1000)}:T>] ${m.author.tag}: ${m.content}`;
      if (m.attachments.size > 0) line += ` [Attachment: ${m.attachments.map(a=>a.url).join(", ")}]`;
      if (m.embeds.length > 0) line += ` [Embed: ${m.embeds.map(e=>e.title?`${e.title} - ${e.description||""}`:e.description||"").join(" | ")}]`;
      return line;
    });

    const transcript = transcriptLines.join("\n");
    const openerId = channel.ticketOpener || sorted.first()?.author.id || "Unknown";

    const embed = new EmbedBuilder()
      .setTitle("🎫 Ticket Closed")
      .setDescription(`**Opened by:** <@${openerId}>\n**Closed by:** ${interaction.user.tag}\n\n**Transcript:**\n\`\`\`\n${transcript}\n\`\`\``)
      .setColor(0xff0000);

    if (logChannel) await logChannel.send({ embeds:[embed] });
    setTimeout(()=>{ channel.delete().catch(()=>{}); }, 5000);
  }
});

// ===== LOGIN =====
client.login(process.env.TOKEN);
