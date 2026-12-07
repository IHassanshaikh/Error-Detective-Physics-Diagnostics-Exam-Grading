import json
import sys
from mathematics.verifier import verify_solution_steps


def main():
    if len(sys.argv) < 3:
        print(json.dumps({"error": "Usage: cli.py <preprocess|verify> <json_payload>"}))
        sys.exit(1)

    command = sys.argv[1]
    payload = json.loads(sys.argv[2])

    if command == "preprocess":
        from vision.preprocess import preprocess_image  # lazy: OpenCV is optional for verification

        res = preprocess_image(payload["input_path"], payload["output_path"])
        print(json.dumps(res))
    elif command == "verify":
        res = verify_solution_steps(
            steps=payload.get("steps", []),
            expected_formula=payload.get("expected_formula"),
            expected_answer=payload.get("expected_answer"),
            tolerance=payload.get("tolerance", 0.02),
        )
        print(json.dumps(res))
    else:
        print(json.dumps({"error": f"Unknown command: {command}"}))
        sys.exit(1)


if __name__ == "__main__":
    main()
