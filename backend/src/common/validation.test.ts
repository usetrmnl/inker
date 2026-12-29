import { describe, it, expect } from 'bun:test';
import { createValidationPipe } from './validation';
import { CreatePluginDto, UpdatePluginDto } from '../plugins/dto/create-plugin.dto';
import { CreateLogDto } from '../api/log/dto/create-log.dto';

// Lists of objects must come through the request validation unchanged.
// Before the fix, [{ key: 'api_key', encrypted: true }] arrived as [[]]: custom
// plugins lost their settings fields (secret ones were then stored in plain
// text), and devices' batch logs arrived empty.
const pipe = createValidationPipe();
const validate = (metatype: any, value: unknown) => pipe.transform(value, { type: 'body', metatype });

const schema = [
  { key: 'api_key', label: 'API key', type: 'password', required: true, encrypted: true },
  { key: 'city', label: 'City', type: 'text', options: ['a', 'b'] },
];

describe('request validation keeps lists of objects', () => {
  it('plugin settings fields, on create', async () => {
    const dto = await validate(CreatePluginDto, { name: 'Weather', slug: 'weather', settingsSchema: schema });
    expect(dto.settingsSchema).toEqual(schema);
  });

  it('plugin settings fields, on update', async () => {
    const dto = await validate(UpdatePluginDto, { settingsSchema: schema });
    expect(dto.settingsSchema).toEqual(schema);
  });

  it('refuses settings fields that are not objects', async () => {
    await expect(validate(CreatePluginDto, { name: 'x', slug: 'x', settingsSchema: ['api_key'] })).rejects.toThrow();
  });

  it('device batch logs', async () => {
    const logs = [{ id: 1, message: 'Wi-Fi connected', created_at: 1767000000, extra: { rssi: -60 } }];
    const dto = await validate(CreateLogDto, { logs });
    expect(dto.logs).toEqual(logs);
  });
});
