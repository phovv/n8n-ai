#!/bin/bash
# Chạy file này trên Mac: bash setup_mcp_in_container.sh
# Yêu cầu: docker đang chạy, container claude-code-runner đang up

docker exec claude-code-runner python3 -c "
import os, json, base64

b64 = 'aW1wb3J0IHsgU2VydmVyIH0gZnJvbSAiQG1vZGVsY29udGV4dHByb3RvY29sL3Nkay9zZXJ2ZXIvaW5kZXguanMiOwppbXBvcnQgeyBTdGRpb1NlcnZlclRyYW5zcG9ydCB9IGZyb20gIkBtb2RlbGNvbnRleHRwcm90b2NvbC9zZGsvc2VydmVyL3N0ZGlvLmpzIjsKaW1wb3J0IHsgQ2FsbFRvb2xSZXF1ZXN0U2NoZW1hLCBMaXN0VG9vbHNSZXF1ZXN0U2NoZW1hIH0gZnJvbSAiQG1vZGVsY29udGV4dHByb3RvY29sL3Nkay90eXBlcy5qcyI7CmNvbnN0IFVSTCA9IHByb2Nlc3MuZW52Lk44Tl9XRUJIT09LX1VSTCB8fCAiaHR0cDovL244bjo1Njc4L3dlYmhvb2svcnVuLXN0YW5kdXAiOwpjb25zdCBzZXJ2ZXIgPSBuZXcgU2VydmVyKHsgbmFtZTogInN0YW5kdXAtbjhuIiwgdmVyc2lvbjogIjEuMC4wIiB9LCB7IGNhcGFiaWxpdGllczogeyB0b29sczoge30gfSB9KTsKc2VydmVyLnNldFJlcXVlc3RIYW5kbGVyKExpc3RUb29sc1JlcXVlc3RTY2hlbWEsIGFzeW5jICgpID0+ICh7IHRvb2xzOiBbeyBuYW1lOiAicnVuX3N0YW5kdXBfd29ya2Zsb3ciLCBkZXNjcmlwdGlvbjogIlJ1biBkYWlseSBzdGFuZHVwIGluIE44TiIsIGlucHV0U2NoZW1hOiB7IHR5cGU6ICJvYmplY3QiLCBwcm9wZXJ0aWVzOiB7fSB9IH1dIH0pKTsKc2VydmVyLnNldFJlcXVlc3RIYW5kbGVyKENhbGxUb29sUmVxdWVzdFNjaGVtYSwgYXN5bmMgKHJlcSkgPT4gewogIGlmIChyZXEucGFyYW1zLm5hbWUgIT09ICJydW5fc3RhbmR1cF93b3JrZmxvdyIpIHRocm93IG5ldyBFcnJvcigiVW5rbm93biB0b29sIik7CiAgdHJ5IHsKICAgIGNvbnN0IHIgPSBhd2FpdCBmZXRjaChVUkwsIHsgbWV0aG9kOiAiUE9TVCIsIGhlYWRlcnM6IHsgIkNvbnRlbnQtVHlwZSI6ICJhcHBsaWNhdGlvbi9qc29uIiB9LCBib2R5OiAie30iIH0pOwogICAgY29uc3QgYiA9IGF3YWl0IHIudGV4dCgpOwogICAgaWYgKCFyLm9rKSByZXR1cm4geyBjb250ZW50OiBbeyB0eXBlOiAidGV4dCIsIHRleHQ6ICJOOE4gZXJyb3IgIiArIHIuc3RhdHVzICsgIjogIiArIGIgfV0sIGlzRXJyb3I6IHRydWUgfTsKICAgIHJldHVybiB7IGNvbnRlbnQ6IFt7IHR5cGU6ICJ0ZXh0IiwgdGV4dDogIlN0YW5kdXAgdHJpZ2dlcmVkISBOOE4gaXMgcnVubmluZyB0aGUgd29ya2Zsb3cuXG4iICsgYiB9XSB9OwogIH0gY2F0Y2goZSkgeyByZXR1cm4geyBjb250ZW50OiBbeyB0eXBlOiAidGV4dCIsIHRleHQ6ICJDYW5ub3QgcmVhY2ggTjhOOiAiICsgZS5tZXNzYWdlIH1dLCBpc0Vycm9yOiB0cnVlIH07IH0KfSk7CmNvbnN0IHRyYW5zcG9ydCA9IG5ldyBTdGRpb1NlcnZlclRyYW5zcG9ydCgpOwphd2FpdCBzZXJ2ZXIuY29ubmVjdCh0cmFuc3BvcnQpOwo='

open('/root/mcp_standup_server.js', 'wb').write(base64.b64decode(b64))
open('/root/package.json', 'w').write(json.dumps({
    'name': 'standup-mcp',
    'version': '1.0.0',
    'type': 'module',
    'dependencies': {'@modelcontextprotocol/sdk': '^1.0.0'}
}))
os.makedirs('/root/.claude', exist_ok=True)
open('/root/.claude/settings.json', 'w').write(json.dumps({
    'mcpServers': {
        'standup-n8n': {
            'command': 'node',
            'args': ['/root/mcp_standup_server.js'],
            'env': {'N8N_WEBHOOK_URL': 'http://n8n:5678/webhook/run-standup'}
        }
    }
}))
print('OK: all files created')
"

echo "--- npm install ---"
docker exec claude-code-runner bash -c "cd /root && npm install --silent && echo 'npm OK'"

echo "--- verify MCP server ---"
docker exec claude-code-runner bash -c "printf '{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/list\",\"params\":{}}' | node /root/mcp_standup_server.js"

echo ""
echo "=== DONE ==="
echo "Chay lenh sau de test standup:"
echo "  docker exec -it claude-code-runner claude"
echo "  > Run my standup for today"
