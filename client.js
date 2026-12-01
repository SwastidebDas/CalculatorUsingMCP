
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import ollama from "ollama";

const client = new Client({
    name: "calculator-client",
    version: "1.0.0"
});

const transport = new StdioClientTransport({
    command: "node",
    args: ["src/server.js"]
});

async function main() {
    try {
        // 1. Connect to MCP server
        await client.connect(transport);

        console.log("Connected to Calculator MCP Server!");

        // 2. Discover available MCP tools
        const result = await client.listTools();

        const mcpTools = result.tools;

        console.log("\nAvailable tools:", mcpTools.map(t => t.name));

        // 3. Convert MCP tool definitions into Ollama tool definitions
        const ollamaTools = mcpTools.map(tool => ({
            type: "function",
            function: {
                name: tool.name,
                description: tool.description,
                parameters: tool.inputSchema
            }
        }));

        // 4. Get user query
        const query = process.argv.slice(2).join(" ");

        if (!query) {
            throw new Error("Please provide a query.");
        }

        // 5. Send query and available tools to Ollama
        const messages = [
            {
                role: "user",
                content: query
            }
        ];

        const response = await ollama.chat({
            model: "llama3.2:latest",
            messages,
            tools: ollamaTools
        });

        // 6. Check whether AI wants to invoke a tool
        const toolCalls = response.message.tool_calls || [];

        if (toolCalls.length === 0) {
            console.log("\nAI:", response.message.content);
            return;
        }

        // Keep the assistant's tool-call message in conversation history
        messages.push(response.message);

        // 7. Execute the tools selected by AI
        for (const toolCall of toolCalls) {
            const { name, arguments: args } = toolCall.function;

            console.log(`\nAI selected tool: ${name}`);
            console.log("Arguments:", args);

            // Invoke the actual MCP tool
            const toolResult = await client.callTool({
                name,
                arguments: args
            });

            // Send tool result back to Ollama
            messages.push({
                role: "tool",
                tool_name: name,
                content: toolResult.content
                    .map(item => item.text ?? JSON.stringify(item))
                    .join("\n")
            });
        }

        // 8. Let AI generate the final response
        const finalResponse = await ollama.chat({
            model: "llama3.2:latest",
            messages,
            tools: ollamaTools
        });

        console.log("\nAI:", finalResponse.message.content);

    } catch (error) {
        console.error("Client error:", error);
    } finally {
        await client.close();
    }
}

main();
