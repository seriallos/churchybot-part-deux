import _ from 'lodash';

import Discord, { SlashCommandBuilder } from 'discord.js';
import { nanoid } from 'nanoid';

import OpenAI from 'openai';

const OPENAI_API_KEY = process.env.CHURCHYBOT_OPENAI_API_KEY;

const openai = new OpenAI({
  apiKey: OPENAI_API_KEY,
});

const DEFAULT_IMAGE_MODEL = 'gpt-image-2.6-flare';
const DEFAULT_CHAT_MODEL = 'gpt-6-luna';

const log = (...args) => {
  console.log('openai:', ...args);
};

const replyWithImage = async (responder, { prompt, model = DEFAULT_IMAGE_MODEL }) => {
  await responder.deferReply();

  try {
    const start = Date.now();
    // GPT image models always return base64-encoded image data
    const image = await openai.images.generate({
      prompt,
      n: 1,
      size: 'auto',
      model,
    });
    const duration = Date.now() - start;

    const data = image.data[0].b64_json;

    // upload the image to Discord as an attachment and reference it from the embed
    const filename = `${nanoid()}.png`;
    const attachment = new Discord.AttachmentBuilder(Buffer.from(data, 'base64'), { name: filename });

    await responder.editReply({
      files: [attachment],
      embeds: [
        new Discord.EmbedBuilder()
          .setDescription(prompt)
          .setImage(`attachment://${filename}`)
          .setFooter({
            text: (
              `Response time: ${_.round(duration).toLocaleString()}ms\n` +
              `Model: ${model}`
            ),
          }),
      ],
    });
  } catch (error) {
    console.error('something bad happened', error);
    await responder.editReply('**Error:** ' + (error.response?.error?.message || error.message || 'unknown'));
  }
};

const replyWithCompletion = async (responder, { prompt, model = DEFAULT_CHAT_MODEL }) => {
  await responder.deferReply();

  try {
    const start = Date.now();
    const completion = await openai.chat.completions.create({
      model,
      messages: [{
        role: 'system',
        content: 'You are a helpful Discord bot. Your responses should be limited to 500 characters. Use markdown when appropriate.',
      }, {
        role: 'user',
        content: prompt,
      }],
    });
    const duration = Date.now() - start;

    await responder.editReply({
      embeds: [
        new Discord.EmbedBuilder()
          .setTitle(prompt)
          .setDescription(completion.choices[0].message.content)
          .setFooter({
            text: (
              `Response time: ${_.round(duration).toLocaleString()}ms\n` +
              `Model: ${model}`
            ),
          }),
      ],
    });
  } catch (error) {
    console.error('something bad happened', error);
    await responder.editReply('**Error:** ' + (error.response?.error?.message || error.message || 'unknown'));
  }
};

export const commands =[{
  command: new SlashCommandBuilder()
    .setName('dalle')
    .setDescription('Submit a prompt to OpenAI Image gen')
    .addStringOption(option =>
      option.setName('prompt')
        .setDescription('Prompt text')
        .setRequired(true)
    )
    .addStringOption(option =>
      option.setName('model')
        .setDescription(`Image model (default ${DEFAULT_IMAGE_MODEL}, e.g. gpt-image-2.6-sunburst)`)
        .setRequired(false)
    ),
  execute: async (interaction) => {
    log('Received dalle interaction');
    const prompt = interaction.options.getString('prompt');
    const model = interaction.options.getString('model');
    log('prompt =', prompt);
    replyWithImage(interaction, {
      prompt,
      model: model || undefined,
    });
  },
}, {
  command: new SlashCommandBuilder()
    .setName('chatgpt')
    .setDescription('Submit a prompt to ChatGPT')
    .addStringOption(option =>
      option.setName('prompt')
        .setDescription('Prompt text')
        .setRequired(true),
    )
    .addStringOption(option =>
      option.setName('model')
        .setDescription(`GPT model (default ${DEFAULT_CHAT_MODEL}, e.g. gpt-6.2-sol, gpt-6.2-astra)`)
        .setRequired(false),
    ),
  execute: async (interaction) => {
    log('Received ChatGPT interaction');
    const prompt = interaction.options.getString('prompt');
    const model = interaction.options.getString('model');
    log('prompt =', prompt);
    replyWithCompletion(interaction, {
      prompt,
      model: model || undefined,
    });
  },
}];

export default async (client) => {
  if (!OPENAI_API_KEY) {
    console.warn('Missing env vars for openai: CHURCHYBOT_OPENAI_API_KEY');
    console.warn('OpenAI commands are disabled!');
  } else {
    // do stuff
  }
}
