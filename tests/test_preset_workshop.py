# -*- coding: utf-8 -*-
"""Tests for Standalone Preset Workshop & Universal Preset Protocol v2."""

from __future__ import annotations

from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from studio import app as studio_app
from studio.core.integrity_guard import verify_studio_integrity


class PresetWorkshopTests(unittest.TestCase):
    def test_builtin_czx15_and_v2_fields_present(self):
        client = TestClient(studio_app.app)
        resp = client.get("/api/recipes")
        self.assertEqual(resp.status_code, 200)
        recs = resp.json().get("recipes") or []
        czx = next((r for r in recs if r.get("id") == "builtin_czx15"), None)
        self.assertIsNotNone(czx)
        self.assertEqual(czx["schema_version"], 2)
        self.assertEqual(czx["target_task"], "video")
        self.assertIn("slots", czx)
        p = czx["params"]
        self.assertEqual(p["steps"], 15)
        self.assertEqual(p["sampler"], "euler")
        self.assertEqual(p["cfg"], 1.0)
        self.assertEqual(
            p["knots"],
            "1,0.99,0.975,0.95,0.915,0.87,0.81,0.735,0.645,0.545,0.435,0.325,0.22,0.13,0.055,0",
        )
        self.assertEqual(p["spark_mode"], "on")
        self.assertEqual(p["spark_tau"], 1.3)
        self.assertEqual(p["spark_warmup"], 0.2)
        self.assertEqual(p["spark_min_rows"], 12288)
        self.assertEqual(p["step_cache"], "off")

    def test_v2_recipe_roundtrip_and_v1_backward_compatibility(self):
        client = TestClient(studio_app.app)
        with TemporaryDirectory() as td:
            recipes_file = Path(td) / "studio_recipes.json"
            with patch.object(studio_app, "RECIPES_FILE", recipes_file):
                # 1. Backward-compatible v1 payload (no schema_version / slots)
                r1 = client.post(
                    "/api/recipes",
                    json={"name": "Legacy V1 Recipe", "params": {"sampler": "euler", "steps": 8}},
                )
                self.assertEqual(r1.status_code, 200, r1.text)
                rec1 = r1.json()["recipe"]
                self.assertEqual(rec1["name"], "Legacy V1 Recipe")
                self.assertEqual(rec1["schema_version"], 2)
                self.assertEqual(rec1["target_task"], "video")

                # 2. Full v2 workshop payload
                r2 = client.post(
                    "/api/recipes",
                    json={
                        "name": "Workshop 5090 Cinema",
                        "desc": "CZX 15-step + RelayVSR x2",
                        "author": "panxxpan",
                        "origin": "pro_capture",
                        "required_models": ["relayvsr_x2_dit"],
                        "schema_version": 2,
                        "target_task": "video",
                        "recommended_vram_gb": 24,
                        "scene_tags": ["cinema", "15step"],
                        "slots": {
                            "base": {"target_task": "video", "submode": "fl2va"},
                            "upscale": {"latent": "off", "pixel": "relayvsr"},
                        },
                        "params": {"sampler": "euler", "steps": 15, "upscaler": "relayvsr"},
                    },
                )
                self.assertEqual(r2.status_code, 200, r2.text)
                rec2 = r2.json()["recipe"]
                self.assertEqual(rec2["recommended_vram_gb"], 24)
                self.assertEqual(rec2["author"], "panxxpan")
                self.assertEqual(rec2["origin"], "pro_capture")
                self.assertEqual(rec2["required_models"], ["relayvsr_x2_dit"])
                self.assertEqual(rec2["scene_tags"], ["cinema", "15step"])
                self.assertEqual(rec2["slots"]["upscale"]["pixel"], "relayvsr")
                self.assertEqual(rec2["params"]["upscaler"], "relayvsr")

                # 3. Delete round-trip
                d2 = client.delete(f"/api/recipes/{rec2['id']}")
                self.assertEqual(d2.status_code, 200)
                ids = [x["id"] for x in d2.json()["recipes"]]
                self.assertNotIn(rec2["id"], ids)
                self.assertIn(rec1["id"], ids)

    def test_comfy_parser_extracts_multi_lora_and_upscalers(self):
        import json
        wf = json.dumps({
            "1": {"class_type": "ManualSigmas", "inputs": {"sigmas": "1,0.9,0.7,0.4,0"}},
            "2": {"class_type": "LoraLoaderModelOnly", "inputs": {"lora_name": "turbo_a.safetensors", "strength_model": 1.0}},
            "3": {"class_type": "LoraLoaderModelOnly", "inputs": {"lora_name": "style_b.safetensors", "strength_model": 0.75}},
            "4": {"class_type": "LoraLoaderModelOnly", "inputs": {"lora_name": "detail_c.safetensors", "strength_model": 0.5}},
            "5": {"class_type": "LatentUpscaleModelLoader", "inputs": {"model_name": "minimax_h3_latent_upscaler_3d_conv_v1_bf16.safetensors"}},
            "6": {"class_type": "RelayVSRUpscale", "inputs": {"model": "relayvsr_x2.safetensors"}},
        })
        with TemporaryDirectory() as td:
            parsed = studio_app._parse_comfy_workflow_json(wf, td, 120)
        p = parsed["params"]
        self.assertEqual(p["lora2"], "style_b.safetensors")
        self.assertEqual(p["lora2_strength"], 0.75)
        self.assertEqual(len(p["extra_loras"]), 1)
        self.assertEqual(p["extra_loras"][0]["file"], "detail_c.safetensors")
        self.assertEqual(p["latent_upscaler"], "3d_conv_v1")
        self.assertEqual(p["upscaler"], "relayvsr")
        self.assertIn("turbo_a.safetensors", p["referenced_models"])

    def test_workshop_static_assets_and_integrity_ok(self):
        client = TestClient(studio_app.app)
        for path in ("/static/js/workspaces/preset-workshop.js", "/static/css/preset-workshop.css"):
            resp = client.get(path)
            self.assertEqual(resp.status_code, 200, path)
            self.assertEqual(resp.headers.get("cache-control"), "no-cache")
        st = verify_studio_integrity(trigger="startup")
        self.assertTrue(st.get("ok"), st)
        self.assertEqual(st.get("stage"), "local")


if __name__ == "__main__":
    unittest.main()
