#!/bin/bash
# Failure Lab - Manual E2E Test Script
# Make sure the core is running: cd core && ./gradlew run

API="http://localhost:7778"
PROXY="http://localhost:7777"

echo "=== Health Check ==="
curl -s "$API/health" | python3 -m json.tool 2>/dev/null || curl -s "$API/health"
echo ""

echo "=== Create delay rule for httpbin.org ==="
curl -s -X POST "$API/rules" \
  -H "Content-Type: application/json" \
  -d '{
    "host": "httpbin.org",
    "pathPrefix": "/get",
    "fault": { "type": "FIXED_DELAY", "delayMs": 2000 }
  }' | python3 -m json.tool 2>/dev/null || echo "(created)"
echo ""

echo "=== List rules ==="
curl -s "$API/rules" | python3 -m json.tool 2>/dev/null || curl -s "$API/rules"
echo ""

echo "=== Test proxy (should add ~2s delay) ==="
echo "Sending request through proxy..."
time curl -s -x "$PROXY" "http://httpbin.org/get" > /dev/null
echo ""

echo "=== Stats ==="
curl -s "$API/stats" | python3 -m json.tool 2>/dev/null || curl -s "$API/stats"
echo ""

echo "=== Events ==="
curl -s "$API/events" | python3 -m json.tool 2>/dev/null || curl -s "$API/events"
echo ""

echo "=== Toggle chaos off ==="
curl -s -X POST "$API/toggle" | python3 -m json.tool 2>/dev/null || curl -s -X POST "$API/toggle"
echo ""

echo "=== Test proxy again (should be fast now) ==="
time curl -s -x "$PROXY" "http://httpbin.org/get" > /dev/null
echo ""

echo "Done!"
