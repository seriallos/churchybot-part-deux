import _ from 'lodash';

import Discord, { SlashCommandBuilder } from 'discord.js';
import { nanoid } from 'nanoid';

import OpenAI from 'openai';

const OPENAI_API_KEY = process.env.CHURCHYBOT_OPENAI_API_KEY;

const openai = new OpenAI({
  apiKey: OPENAI_API_KEY,
});

const DEFAULT_IMAGE_MODEL = 'gpt-image-2.6-sunburst';
const DEFAULT_CHAT_MODEL = 'gpt-6.2-astra';

const log = (...args) => {
  console.log('openai:', ...args);
};

// Lets the chat model decide to answer with a picture instead of (or as well as) text
const IMAGE_TOOL = {
  type: 'function',
  name: 'generate_image',
  description: (
    'Generate an image and attach it to the reply. Use this only when the user asks for a picture, ' +
    'drawing, illustration, photo, logo, meme or other visual. Do not use it for questions that can ' +
    'be answered with text.'
  ),
  parameters: {
    type: 'object',
    properties: {
      prompt: {
        type: 'string',
        description: 'A detailed description of the image to generate',
      },
    },
    required: ['prompt'],
    additionalProperties: false,
  },
  strict: true,
};

const SYSTEM_PROMPT = (
  'You are a helpful Discord bot. Your responses should be limited to 500 characters. ' +
  'Use markdown when appropriate. If the user asks for an image, call the generate_image tool ' +
  'rather than describing the image in text.'
);

// Discord embed limits
const MAX_TITLE = 256;
const MAX_DESCRIPTION = 4096;

const footer = (start, ...models) => ({
  text: (
    `Response time: ${_.round(Date.now() - start).toLocaleString()}ms\n` +
    `Model: ${_.join(models, ' + ')}`
  ),
});

const errorMessage = error => '**Error:** ' + (error.error?.message || error.message || 'unknown');

// Generates an image and returns it as a Discord attachment
const generateImage = async (prompt, model = DEFAULT_IMAGE_MODEL) => {
  // GPT image models always return base64-encoded image data
  const image = await openai.images.generate({
    prompt,
    n: 1,
    size: 'auto',
    model,
  });

  const filename = `${nanoid()}.png`;
  return new Discord.AttachmentBuilder(Buffer.from(image.data[0].b64_json, 'base64'), { name: filename });
};

const replyWithImage = async (responder, { prompt, model = DEFAULT_IMAGE_MODEL }) => {
  await responder.deferReply();

  try {
    const start = Date.now();
    const attachment = await generateImage(prompt, model);

    // upload the image to Discord as an attachment and reference it from the embed
    await responder.editReply({
      files: [attachment],
      embeds: [
        new Discord.EmbedBuilder()
          .setDescription(_.truncate(prompt, { length: MAX_DESCRIPTION }))
          .setImage(`attachment://${attachment.name}`)
          .setFooter(footer(start, model)),
      ],
    });
  } catch (error) {
    console.error('something bad happened', error);
    await responder.editReply(errorMessage(error));
  }
};

const replyWithCompletion = async (responder, { prompt, model = DEFAULT_CHAT_MODEL }) => {
  await responder.deferReply();

  try {
    const start = Date.now();
    // the Responses API is required for tool use on the newer models
    const response = await openai.responses.create({
      model,
      instructions: SYSTEM_PROMPT,
      input: prompt,
      tools: [IMAGE_TOOL],
    });

    const text = _.trim(response.output_text);
    const embed = new Discord.EmbedBuilder().setTitle(_.truncate(prompt, { length: MAX_TITLE }));
    const files = [];
    const models = [model];

    if (text) {
      embed.setDescription(_.truncate(text, { length: MAX_DESCRIPTION }));
    }

    // the model asked for an image: generate it and attach it to the reply
    const imageCall = _.find(response.output, { type: 'function_call', name: IMAGE_TOOL.name });
    if (imageCall) {
      const imagePrompt = JSON.parse(imageCall.arguments).prompt || prompt;
      log('image requested, prompt =', imagePrompt);
      const attachment = await generateImage(imagePrompt);
      files.push(attachment);
      embed.setImage(`attachment://${attachment.name}`);
      models.push(DEFAULT_IMAGE_MODEL);
    } else if (!text) {
      embed.setDescription('*No response*');
    }

    embed.setFooter(footer(start, ...models));

    await responder.editReply({ files, embeds: [embed] });
  } catch (error) {
    console.error('something bad happened', error);
    await responder.editReply(errorMessage(error));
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
        .setDescription(`Image model (default ${DEFAULT_IMAGE_MODEL}, e.g. gpt-image-2.6-flare for faster results)`)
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
}, ..._.map(['chatgpt', 'slop'], name => ({
  // /slop is an alias for /chatgpt
  command: new SlashCommandBuilder()
    .setName(name)
    .setDescription('Ask ChatGPT something; it replies with text, or an image if you ask for one')
    .addStringOption(option =>
      option.setName('prompt')
        .setDescription('Prompt text')
        .setRequired(true),
    )
    .addStringOption(option =>
      option.setName('model')
        .setDescription(`GPT model (default ${DEFAULT_CHAT_MODEL}, e.g. gpt-6.2-sol, gpt-6-luna for cheaper/faster)`)
        .setRequired(false),
    ),
  execute: async (interaction) => {
    log(`Received ${name} interaction`);
    const prompt = interaction.options.getString('prompt');
    const model = interaction.options.getString('model');
    log('prompt =', prompt);
    replyWithCompletion(interaction, {
      prompt,
      model: model || undefined,
    });
  },
}))];

export default async (client) => {
  if (!OPENAI_API_KEY) {
    console.warn('Missing env vars for openai: CHURCHYBOT_OPENAI_API_KEY');
    console.warn('OpenAI commands are disabled!');
  } else {
    // do stuff
  }
}
