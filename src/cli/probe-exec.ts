import { connectMcp } from '../mcp/connect.js';
import { McpSession } from '../mcp/mcp-client.js';
import { assertHttpAllowed } from '../util/http-allow.js';
import { parseHeaderLines } from '../util/headers.js';
import { classifyEndpoint } from '../capabilities/probe.js';
import { VERSION } from '../version.js';

export async function executeProbe(options: {
    url: string;
    headers: string[];
    timeout: number;
    allowHttp: boolean;
    format: 'text' | 'json';
}): Promise<void> {
    assertHttpAllowed(new URL(options.url), options.allowHttp);

    const headers = parseHeaderLines(options.headers);
    const conn = await connectMcp({
        url: options.url,
        headers,
        timeoutMs: options.timeout * 1000
    });

    try {
        const session = new McpSession(conn.client, conn.transportKind);
        const tools = await session.listToolNames();
        const report = classifyEndpoint(tools);

        const transportLabel = conn.transportKind === 'sse' ? 'sse' : 'streamable-http';

        if (options.format === 'json') {
            console.log(
                JSON.stringify(
                    {
                        endpoint: options.url,
                        transport: transportLabel,
                        initialize: 'OK',
                        toolsList: 'OK',
                        toolNames: tools,
                        capabilities: {
                            readStructuredSummaries: report.readStructuredSummaries,
                            readAnnotations: report.readAnnotations,
                            readEvents: report.readEvents,
                            createMemories: report.createMemories
                        },
                        missingTools: {
                            summariesMode: report.missingForSummariesMode,
                            eventsMode: report.missingForEventsMode,
                            annotationsMode: report.missingForAnnotationsMode
                        },
                        classification: report.classification,
                        migratorVersion: VERSION
                    },
                    null,
                    2
                )
            );
            return;
        }

        console.log(`Endpoint: ${options.url}`);
        console.log(`Transport: ${transportLabel}`);
        console.log(`Initialize: OK`);
        console.log(`Tools/list: OK`);
        console.log('');
        console.log('Capabilities');
        console.log(`- Read structured summaries: ${report.readStructuredSummaries ? 'YES' : 'NO'}`);
        console.log(`- Read annotations: ${report.readAnnotations ? 'YES' : 'NO'}`);
        console.log(`- Read events: ${report.readEvents ? 'YES' : 'NO'}`);
        console.log(`- Create memories: ${report.createMemories ? 'YES' : 'NO'}`);
        console.log('');
        if (report.missingForSummariesMode.length) {
            console.log(`Missing for summaries mode: ${report.missingForSummariesMode.join(', ')}`);
        }
        if (report.missingForEventsMode.length) {
            console.log(`Missing for events mode: ${report.missingForEventsMode.join(', ')}`);
        }
        if (report.missingForAnnotationsMode.length) {
            console.log(`Missing for annotations mode: ${report.missingForAnnotationsMode.join(', ')}`);
        }
        console.log('');
        console.log(`Classification: ${report.classification}`);
    } finally {
        await conn.close();
    }
}
