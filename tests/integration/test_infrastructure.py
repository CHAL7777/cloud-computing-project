"""The deployed resources match the design (checked through the AWS APIs, not the code)."""


def test_buckets_block_public_access_and_encrypt(outputs, s3):
    for bucket in (outputs["raw_bucket"], outputs["processed_bucket"], outputs["frontend_bucket"]):
        block = s3.get_public_access_block(Bucket=bucket)["PublicAccessBlockConfiguration"]
        assert all(block.values()), bucket
        rule = s3.get_bucket_encryption(Bucket=bucket)["ServerSideEncryptionConfiguration"]["Rules"][0]
        assert rule["ApplyServerSideEncryptionByDefault"]["SSEAlgorithm"] == "AES256"


def test_only_videos_prefix_triggers_processing(outputs, s3):
    config = s3.get_bucket_notification_configuration(Bucket=outputs["raw_bucket"])
    [target] = config["LambdaFunctionConfigurations"]
    assert target["LambdaFunctionArn"].endswith(outputs["processor_function"])
    assert target["Events"] == ["s3:ObjectCreated:*"]
    rules = target["Filter"]["Key"]["FilterRules"]
    assert {"Name": "Prefix", "Value": "videos/"} in [
        {"Name": r["Name"].capitalize(), "Value": r["Value"]} for r in rules]


def test_tables_and_indexes(aws_client):
    ddb = aws_client("dynamodb")
    expected = {
        "edustream-users": set(),
        "edustream-courses": {"status-createdAt-index", "instructorId-createdAt-index"},
        "edustream-lessons": set(),
        "edustream-enrollments": {"courseId-userId-index"},
        "edustream-payments": {"userId-createdAt-index"},
    }
    for table, indexes in expected.items():
        description = ddb.describe_table(TableName=table)["Table"]
        assert description["BillingModeSummary"]["BillingMode"] == "PAY_PER_REQUEST"
        assert {g["IndexName"] for g in description.get("GlobalSecondaryIndexes", [])} == indexes


def test_processor_runtime_limits_and_failure_handling(outputs, aws_client):
    lam = aws_client("lambda")
    config = lam.get_function_configuration(FunctionName=outputs["processor_function"])
    assert config["Runtime"] == "python3.12"
    assert (config["Timeout"], config["MemorySize"]) == (900, 3008)
    assert config["EphemeralStorage"]["Size"] == 10240
    invoke = lam.get_function_event_invoke_config(FunctionName=outputs["processor_function"])
    assert invoke["MaximumRetryAttempts"] == 2
    assert invoke["DestinationConfig"]["OnFailure"]["Destination"].endswith(
        "processing-failures")
