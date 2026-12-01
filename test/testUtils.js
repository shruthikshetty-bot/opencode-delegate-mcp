export function createFakeServer() {
  const tools = new Map();
  return {
    tools,
    tool(name, description, schema, annotations, handler) {
      tools.set(name, { name, description, schema, annotations, handler });
    },
    get(name) {
      return tools.get(name);
    },
  };
}

export function parseResponse(response) {
  return JSON.parse(response.content[0].text);
}
