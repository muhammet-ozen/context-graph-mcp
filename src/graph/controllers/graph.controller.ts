import { Controller, Get, Query } from '@nestjs/common';
import { GraphExportService } from '../services/graph-export.service.js';

@Controller('graph')
export class GraphController {
  constructor(private readonly graphExport: GraphExportService) {}

  @Get()
  async view(@Query('project') project?: string): Promise<Response> {
    return this.htmlResponse(await this.graphExport.renderHtml(project));
  }

  @Get('export')
  async download(@Query('project') project?: string): Promise<Response> {
    const html = await this.graphExport.renderHtml(project);
    return this.htmlResponse(html, this.fileName(project));
  }

  private htmlResponse(html: string, fileName?: string): Response {
    const headers = new Headers({ 'Content-Type': 'text/html; charset=utf-8' });
    if (fileName) {
      headers.set('Content-Disposition', `attachment; filename="${fileName}"`);
    }
    return new Response(html, { headers });
  }

  private fileName(project?: string): string {
    const scope = project ? `-${project.replace(/[^\w.-]+/g, '_')}` : '';
    const date = new Date().toISOString().slice(0, 10);
    return `context-graph${scope}-${date}.html`;
  }
}
