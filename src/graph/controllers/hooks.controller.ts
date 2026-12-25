import {
  Body,
  Controller,
  HttpCode,
  Post,
  StandardSchemaValidationPipe,
  UsePipes,
} from '@nestjs/common';
import * as z from 'zod';
import { HookContextService } from '../services/hook-context.service.js';

const sessionStartSchema = z.object({
  session_id: z.string().optional(),
  cwd: z.string().optional(),
  source: z.string().optional(),
});

const preToolUseSchema = z.object({
  session_id: z.string().optional(),
  cwd: z.string().optional(),
  tool_input: z.object({ file_path: z.string().optional() }).optional(),
});

// Receives Claude Code hook input and answers with hook output JSON.
@Controller('hooks')
@UsePipes(new StandardSchemaValidationPipe())
export class HooksController {
  constructor(private readonly context: HookContextService) {}

  @Post('session-start')
  @HttpCode(200)
  async sessionStart(
    @Body({ schema: sessionStartSchema })
    body: z.infer<typeof sessionStartSchema>,
  ) {
    const text = await this.context.sessionStart({
      cwd: body.cwd,
      sessionId: body.session_id,
      source: body.source,
    });
    return this.additionalContext('SessionStart', text);
  }

  @Post('pre-tool-use')
  @HttpCode(200)
  async preToolUse(
    @Body({ schema: preToolUseSchema })
    body: z.infer<typeof preToolUseSchema>,
  ) {
    const text = await this.context.beforeEdit({
      cwd: body.cwd,
      sessionId: body.session_id,
      file: body.tool_input?.file_path,
    });
    return text ? this.additionalContext('PreToolUse', text) : {};
  }

  private additionalContext(hookEventName: string, additionalContext: string) {
    return { hookSpecificOutput: { hookEventName, additionalContext } };
  }
}
