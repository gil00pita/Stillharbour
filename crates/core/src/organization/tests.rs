use super::*;

fn template(pattern: &str) -> OrganizationTemplate {
    OrganizationTemplate {
        pattern: pattern.into(),
        event: "Holiday".into(),
        missing_date: MissingDatePolicy::Undated,
        filename_stem_case: None,
    }
}
fn source(path: &str) -> PreviewSource {
    PreviewSource {
        id: path.into(),
        root_id: "root".into(),
        root_identity: "native-identity".into(),
        native_path: path.as_bytes().to_vec(),
        relative_path: Some(path.into()),
        display_path: path.into(),
        revision: "revision".into(),
        bytes: 42,
        capture: Some("2024-02-29T23:45:12.123".into()),
        metadata: None,
        available: true,
        companion_candidates: 1,
    }
}
fn run(pattern: &str, sources: Vec<PreviewSource>) -> OrganizationPreview {
    preview("1".into(), template(pattern), sources).unwrap()
}

#[test]
fn custom_missing_date_folder_is_literal_and_only_replaces_date_dependent_paths() {
    let mut rules = template("{capture:%Y}/{quarter}/{sequence:04}.{ext}");
    rules.missing_date = MissingDatePolicy::Custom("À trier".into());
    rules.filename_stem_case = Some(FilenameStemCase::Lowercase);
    let examples = template_examples(rules.clone()).unwrap();
    assert_eq!(
        examples.rows[3].target_relative_path.as_deref(),
        Some("À trier/img_0424.JPG")
    );
    let mut missing = source("A/Mixed.JpG");
    missing.capture = None;
    let rows = render_library_rows(&rules, &[missing.clone(), source("B.JPG")], 1).unwrap();
    assert!(rows[0].used_undated);
    assert_eq!(rows[0].capture_missing, Some(true));
    assert_eq!(
        rows[0].target_relative_path.as_deref(),
        Some("À trier/mixed.JpG")
    );
    assert_eq!(
        rows[1].target_relative_path.as_deref(),
        Some("2024/Q1/0002.JPG")
    );
    rules.pattern = "Keep/{original_stem}.{ext}".into();
    let rows = render_library_rows(&rules, &[missing], 1).unwrap();
    assert!(!rows[0].used_undated);
    assert_eq!(
        rows[0].target_relative_path.as_deref(),
        Some("Keep/mixed.JpG")
    );
}

#[test]
fn custom_missing_date_folder_rejects_nonportable_names_before_rendering() {
    let mut rules = template("{capture:%Y}/{original_stem}.{ext}");
    for name in [
        "",
        "   ",
        ".",
        "..",
        "../Photos",
        "/Photos",
        "A/B",
        "A\\B",
        "C:Photos",
        "NUL",
        "COM1.jpg",
        "Bad?",
        "Bad.",
        "Bad ",
        "line\nbreak",
        &"é".repeat(128),
    ] {
        rules.missing_date = MissingDatePolicy::Custom(name.into());
        assert!(validate_template(&rules).is_err(), "{name:?}");
    }
}

#[test]
fn custom_missing_date_folder_binds_preview_identity_and_checks_collisions() {
    let mut rules = template("{capture:%Y}/{original_stem}.{ext}");
    let mut missing = source("A/Mixed.JPG");
    missing.capture = None;
    let sources = vec![missing, source("B/Mixed.JPG")];
    rules.missing_date = MissingDatePolicy::Custom("2024".into());
    let first = preview("1".into(), rules.clone(), sources.clone()).unwrap();
    assert_eq!(first.policy, "organization-preview-v3");
    assert_eq!(first.blocked, 2);
    rules.missing_date = MissingDatePolicy::Custom("Unsorted".into());
    let second = preview("1".into(), rules, sources).unwrap();
    assert_ne!(first.fingerprint, second.fingerprint);
    assert_eq!(second.blocked, 0);
    assert!(!second.execution_available);
}

#[test]
fn skip_missing_dates_retains_rows_without_proposing_a_target_or_renumbering() {
    let mut rules = template("{capture:%Y}/{sequence:04}.{ext}");
    rules.missing_date = MissingDatePolicy::Skip;
    let mut missing = source("a.JPG");
    missing.capture = None;
    let preview = preview("1".into(), rules, vec![missing, source("b.JPG")]).unwrap();
    assert_eq!(preview.proposed, 1);
    assert_eq!(preview.blocked, 0);
    assert_eq!(
        preview.rows[0].skip_reason,
        Some(OrganizationSkipReason::MissingCaptureDate)
    );
    assert!(preview.rows[0].target_relative_path.is_none());
    assert_eq!(
        preview.rows[1].target_relative_path.as_deref(),
        Some("2024/0002.JPG")
    );
    assert!(!preview.execution_available);
}

#[test]
fn missing_dates_do_not_skip_date_independent_layouts_and_legacy_rows_omit_new_context() {
    let mut missing = source("Keep/Photo.JPG");
    missing.capture = None;
    let mut rules = template("{original_stem}.{ext}");
    rules.missing_date = MissingDatePolicy::Skip;
    let rows = render_library_rows(&rules, &[missing.clone()], 1).unwrap();
    assert_eq!(rows[0].capture_missing, Some(true));
    assert!(rows[0].skip_reason.is_none());
    assert_eq!(rows[0].target_relative_path.as_deref(), Some("Photo.JPG"));
    let legacy = run("{original_stem}.{ext}", vec![missing]);
    let encoded = serde_json::to_value(&legacy.rows[0]).unwrap();
    assert!(encoded.get("captureMissing").is_none());
    assert!(encoded.get("skipReason").is_none());
}

#[test]
fn illustrative_examples_use_native_filename_case_fallback_and_skip_policies() {
    let mut rules = template("{capture:%Y}/{sequence:04}.{ext}");
    let examples = template_examples(rules.clone()).unwrap();
    assert!(examples.sample_only);
    assert_eq!(examples.rows.len(), 4);
    assert_eq!(
        examples.rows[0].target_relative_path.as_deref(),
        Some("2026/0001.JPG")
    );
    assert_eq!(
        examples.rows[3].target_relative_path.as_deref(),
        Some("Undated/IMG_0424.JPG")
    );
    rules.missing_date = MissingDatePolicy::Skip;
    let examples = template_examples(rules.clone()).unwrap();
    assert!(examples.rows[3].skip_reason.is_some());
    rules.pattern = "{country}/{city}/{original_stem}.{ext}".into();
    rules.filename_stem_case = Some(FilenameStemCase::Lowercase);
    let examples = template_examples(rules).unwrap();
    assert_eq!(
        examples.rows[0].target_relative_path.as_deref(),
        Some("Portugal/Lagos/img_0421.JPG")
    );
    assert!(examples.rows.iter().all(|r| r.skip_reason.is_none()));
}

#[test]
fn saved_skip_examples_cannot_claim_a_resolved_missing_date_target() {
    let mut rules = template("{capture:%Y}/{original_stem}.{ext}");
    rules.missing_date = MissingDatePolicy::Skip;
    assert!(
        validate_samples(
            &rules,
            &[TemplateSample {
                relative_path: "sample.JPG".into(),
                capture: None,
                metadata: None,
                sequence: 1,
                expected_target: "Undated/sample.JPG".into()
            }]
        )
        .is_err()
    );
}
#[test]
fn filename_stem_case_preserve_keeps_legacy_template_serialization_and_preview_identity() {
    let original = template("{original_stem}.{ext}");
    let value = serde_json::to_value(&original).unwrap();
    assert!(value.get("filenameStemCase").is_none());
    let mut explicit: OrganizationTemplate = serde_json::from_value(value.clone()).unwrap();
    explicit.filename_stem_case = Some(FilenameStemCase::Preserve);
    assert_eq!(serde_json::to_value(&explicit).unwrap(), value);
    let first = preview("1".into(), original, vec![source("Mixed.JPG")]).unwrap();
    let second = preview("1".into(), explicit, vec![source("Mixed.JPG")]).unwrap();
    assert_eq!(first.fingerprint, second.fingerprint);
}
#[test]
fn filename_stem_case_changes_only_proposed_stems_and_applies_to_undated_fallback() {
    for (case, stem) in [
        (FilenameStemCase::Lowercase, "mixed.part"),
        (FilenameStemCase::Uppercase, "MIXED.PART"),
    ] {
        let mut template = template("KeepCase/{original_stem}.{ext}");
        template.filename_stem_case = Some(case);
        let input = source("OriginalFolder/MiXeD.part.JpG");
        let p = preview("1".into(), template.clone(), vec![input.clone()]).unwrap();
        assert_eq!(p.rows[0].source_path, "OriginalFolder/MiXeD.part.JpG");
        assert_eq!(
            p.rows[0].target_relative_path,
            Some(format!("KeepCase/{stem}.JpG"))
        );
        template.pattern = "{capture:%Y}/{original_stem}.{ext}".into();
        let mut input = input;
        input.capture = None;
        let p = preview("1".into(), template, vec![input]).unwrap();
        assert_eq!(
            p.rows[0].target_relative_path,
            Some(format!("Undated/{stem}.JpG"))
        );
        assert!(p.rows[0].used_undated);
    }
}
#[test]
fn filename_stem_case_rechecks_collisions_and_expanded_unicode_lengths() {
    let mut template = template("{original_stem}.{ext}");
    template.filename_stem_case = Some(FilenameStemCase::Lowercase);
    let p = preview(
        "1".into(),
        template.clone(),
        vec![source("A.JPG"), source("a.JPG")],
    )
    .unwrap();
    assert!(
        p.rows
            .iter()
            .all(|row| row.issues.contains(&OrganizationIssue::Collision))
    );
    let p = preview(
        "1".into(),
        template,
        vec![source(&format!("{}.JPG", "İ".repeat(100)))],
    )
    .unwrap();
    assert!(p.rows[0].issues.contains(&OrganizationIssue::InvalidPath));
    assert!(p.rows[0].target_relative_path.is_none());
    let mut value = serde_json::to_value(super::tests::template("{original_stem}.{ext}")).unwrap();
    value["filenameStemCase"] = serde_json::json!("unreviewed-policy");
    assert!(serde_json::from_value::<OrganizationTemplate>(value).is_err());
}

#[test]
fn presets_resolve_capture_local_time_and_keep_extension_case() {
    let p = run(
        "{event}/{capture:%Y}/{capture:%Y-%m-%d}/{original_stem}.{ext}",
        vec![source("folder/港.JPG")],
    );
    assert_eq!(
        p.rows[0].target_relative_path.as_deref(),
        Some("Holiday/2024/2024-02-29/港.JPG")
    );
    assert_eq!(p.proposed, 1);
    assert!(!p.execution_available);
    assert_eq!(p.rows[0].companion_candidates, 1);
    assert_eq!(
        p.rows[0].source_components.as_deref(),
        Some(["folder".to_owned(), "港.JPG".to_owned()].as_slice())
    );
}

#[test]
fn legacy_row_serialization_stays_exact_and_source_components_follow_host_native_separators() {
    let p = run(
        "{original_stem}.{ext}",
        vec![source("Family/Trips/photo.JPG")],
    );
    let mut old = serde_json::to_value(&p.rows[0]).unwrap();
    old.as_object_mut().unwrap().remove("sourceComponents");
    let decoded: OrganizationRow = serde_json::from_value(old.clone()).unwrap();
    assert!(decoded.source_components.is_none());
    assert_eq!(serde_json::to_value(decoded).unwrap(), old);
    let p = run("{original_stem}.{ext}", vec![source("Family\\photo.JPG")]);
    #[cfg(windows)]
    assert_eq!(
        p.rows[0].source_components.as_ref().unwrap(),
        &["Family", "photo.JPG"]
    );
    #[cfg(unix)]
    assert_eq!(
        p.rows[0].source_components.as_ref().unwrap(),
        &["Family\\photo.JPG"]
    );
}

#[test]
fn rejects_general_code_unknown_tokens_and_unsafe_date_directives() {
    for pattern in [
        "",
        "/root/{ext}",
        "a//b",
        "{camera_model_unreviewed}",
        "{capture:%n}",
        "{capture:%t}",
        "{capture:%F}",
        "{capture:%}",
        "{capture:}",
        "{sequence:0}",
        "{sequence:999999999}",
        "{ext",
        "ext}",
        "{event:{ext}}",
        "x\n{ext}",
        "C:\\{ext}",
        "{capture:%Y/%m}",
    ] {
        assert!(
            preview("1".into(), template(pattern), vec![source("a.jpg")]).is_err(),
            "{pattern:?}"
        );
    }
}

#[test]
fn no_silent_filesystem_date_fallback_and_explicit_missing_value_policy() {
    let mut s = source("a.JPG");
    s.capture = None;
    let p = run("{event}/{capture:%Y}/{sequence:04}.{ext}", vec![s.clone()]);
    assert_eq!(
        p.rows[0].target_relative_path.as_deref(),
        Some("Undated/a.JPG")
    );
    assert!(p.rows[0].used_undated);
    let mut t = template("{capture:%Y}/{original_stem}.{ext}");
    t.missing_date = MissingDatePolicy::Block;
    assert_eq!(
        preview("1".into(), t, vec![s]).unwrap().rows[0].issues,
        vec![OrganizationIssue::MissingCaptureDate]
    );
    let mut t = template("{event}/{original_stem}.{ext}");
    t.event.clear();
    assert_eq!(
        preview("1".into(), t, vec![source("a.jpg")]).unwrap().rows[0].issues,
        vec![OrganizationIssue::MissingValue]
    );
}

#[test]
fn rejects_injected_values_reserved_devices_and_unsafe_components() {
    for event in [
        "..", ".", "a/b", "a\\b", "a\0b", "AUX", "NUL.txt", "COM1", "LPT¹", "a.", "a ", "x:y",
        "x\ny", "CON .jpg", "CONIN$",
    ] {
        let mut t = template("{event}/{original_stem}.{ext}");
        t.event = event.into();
        assert_eq!(
            preview("1".into(), t, vec![source("a.jpg")])
                .unwrap()
                .blocked,
            1,
            "{event:?}"
        );
    }
    assert!(
        preview(
            "1".into(),
            template("../{capture:%Y}/{original_stem}.{ext}"),
            vec![source("a.jpg")]
        )
        .is_err()
    );
    for pattern in ["NUL/{original_stem}.{ext}", "{original_stem}.png"] {
        assert_eq!(run(pattern, vec![source("a.jpg")]).blocked, 1);
    }
    let long = format!("{}.jpg", "港".repeat(90));
    assert_eq!(run("{original_stem}.{ext}", vec![source(&long)]).blocked, 1);
}

#[test]
fn stable_sequence_and_fingerprint_bind_policy_revision_and_native_identity() {
    let pattern = "{capture:%Y}/{sequence:04}_{original_stem}.{ext}";
    let a = source("a.jpg");
    let b = source("b.jpg");
    let first = run(pattern, vec![b.clone(), a.clone()]);
    let second = run(pattern, vec![a.clone(), b.clone()]);
    assert_eq!(first.fingerprint, second.fingerprint);
    assert_eq!(
        first.rows[0].target_relative_path.as_deref(),
        Some("2024/0001_a.jpg")
    );
    for changed in [
        PreviewSource {
            revision: "changed".into(),
            ..a.clone()
        },
        PreviewSource {
            root_identity: "changed".into(),
            ..a.clone()
        },
        PreviewSource {
            native_path: vec![255],
            ..a.clone()
        },
    ] {
        assert_ne!(
            first.fingerprint,
            run(pattern, vec![changed, b.clone()]).fingerprint
        );
    }
    assert_ne!(
        first.fingerprint,
        preview("2".into(), template(pattern), vec![a, b])
            .unwrap()
            .fingerprint
    );
    assert_ne!(
        first.fingerprint,
        run(
            "{sequence:04}.{ext}",
            vec![source("a.jpg"), source("b.jpg")]
        )
        .fingerprint
    );
}

#[test]
fn every_collision_participant_is_blocked_and_targets_stay_visible() {
    let p = run(
        "{original_stem}.{ext}",
        vec![
            source("a/photo.jpg"),
            source("b/photo.jpg"),
            source("c/PHOTO.jpg"),
        ],
    );
    assert_eq!(p.blocked, 3);
    assert!(p.rows.iter().all(|r| r.target_relative_path.is_some()));
    assert!(p.rows[0].issues.contains(&OrganizationIssue::Collision));
    assert!(
        p.rows[2]
            .issues
            .contains(&OrganizationIssue::PossibleCaseCollision)
    );
}

#[test]
fn undated_fallback_cannot_turn_another_proposed_file_into_a_directory() {
    let mut undated = source("photo.jpg");
    undated.capture = None;
    let p = run(
        "Undated/{original_folder}/{capture:%Y}_{original_stem}.{ext}",
        vec![undated, source("photo.jpg/a.jpg")],
    );
    assert_eq!(p.blocked, 2);
    assert!(
        p.rows
            .iter()
            .all(|row| row.issues.contains(&OrganizationIssue::Collision))
    );
}

#[test]
fn missing_offline_and_lossy_paths_are_not_ready_sources() {
    let mut s = source("a.jpg");
    s.available = false;
    let mut bad = source("b.jpg");
    bad.relative_path = None;
    let p = run("{original_stem}.{ext}", vec![s, bad]);
    assert_eq!(p.blocked, 2);
    assert_eq!(p.rows[0].issues, vec![OrganizationIssue::SourceUnavailable]);
    assert_eq!(p.rows[1].issues, vec![OrganizationIssue::NonUnicodePath]);
}

#[test]
fn bounded_inputs_and_nonlossy_byte_totals() {
    assert!(preview("1".into(), template("{ext}"), vec![]).is_err());
    assert!(
        preview(
            "1".into(),
            template("{ext}"),
            vec![source("a.jpg"); PREVIEW_LIMIT + 1]
        )
        .is_err()
    );
    let mut s = source("a.jpg");
    s.bytes = u64::MAX;
    assert_eq!(
        run("{original_stem}.{ext}", vec![s.clone(), s]).selected_bytes,
        "36893488147419103230"
    );
}
#[test]
fn template_examples_use_the_preview_resolver_without_filesystem_access() {
    use super::{MissingDatePolicy, OrganizationTemplate, TemplateSample, validate_samples};
    let mut template = OrganizationTemplate {
        pattern: "{capture:%Y}/{original_folder}/{sequence:03}_{original_stem}.{ext}".into(),
        event: String::new(),
        missing_date: MissingDatePolicy::Undated,
        filename_stem_case: None,
    };
    let mut sample = TemplateSample {
        relative_path: "Holiday/IMG.JPG".into(),
        capture: Some("2026-10-31T14:30:00.123".into()),
        metadata: None,
        sequence: 12,
        expected_target: "2026/Holiday/012_IMG.JPG".into(),
    };
    validate_samples(&template, &[sample.clone()]).unwrap();
    sample.expected_target = "2026/Holiday/012_IMG.jpg".into();
    assert!(validate_samples(&template, &[sample.clone()]).is_err());
    sample.capture = None;
    sample.expected_target = "Undated/IMG.JPG".into();
    validate_samples(&template, &[sample.clone()]).unwrap();
    template.missing_date = MissingDatePolicy::Block;
    assert!(validate_samples(&template, &[sample.clone()]).is_err());
    template.pattern = "{original_stem}.{ext}".into();
    sample.expected_target = "IMG.JPG".into();
    for path in [
        "../IMG.JPG",
        "C:/IMG.JPG",
        "a\\IMG.JPG",
        "/IMG.JPG",
        "a//IMG.JPG",
        "NUL/IMG.JPG",
    ] {
        sample.relative_path = path.into();
        assert!(
            validate_samples(&template, &[sample.clone()]).is_err(),
            "{path}"
        );
    }
    sample.relative_path = "Holiday/IMG.JPG".into();
    for date in [
        "2026-02-30T12:00:00",
        "2026-10-31T14:30:00Z",
        "",
        "not a date",
    ] {
        sample.capture = Some(date.into());
        assert!(validate_samples(&template, &[sample.clone()]).is_err());
    }
    sample.capture = None;
    for sequence in [0, 241, u32::MAX] {
        sample.sequence = sequence;
        assert!(validate_samples(&template, &[sample.clone()]).is_err());
    }
    sample.sequence = 1;
    validate_samples(&template, &vec![sample.clone(); 4]).unwrap();
    assert!(validate_samples(&template, &vec![sample; 5]).is_err());
}

#[test]
fn quarters_embedded_locations_tags_and_camera_fields_resolve_without_guessing() {
    let mut input = source("photo.ARW");
    input.capture = Some("2026-11-07T14:30:52".into());
    input.metadata = Some(OrganizationMetadata {
        country: Some("Portugal".into()),
        region: Some("Algarve".into()),
        city: Some("Lagos".into()),
        place: Some("Belem".into()),
        tag: Some("Nature".into()),
        subcategory: Some("Birds".into()),
        subject: Some("Kingfishers".into()),
        camera_type: Some("Mirrorless".into()),
        brand: Some("Sony".into()),
        model: Some("A7-IV".into()),
        file_format: Some("ARW".into()),
    });
    for (pattern, expected) in [
        (
            "{capture:%Y}/{quarter}/{original_stem}.{ext}",
            "2026/Q4/photo.ARW",
        ),
        (
            "{capture:%Y}/{capture:%m}/{capture:%d}/{original_stem}.{ext}",
            "2026/11/07/photo.ARW",
        ),
        (
            "{country}/{region}/{city}/{place}/{original_stem}.{ext}",
            "Portugal/Algarve/Lagos/Belem/photo.ARW",
        ),
        (
            "{tag}/{subcategory}/{subject}/{original_stem}.{ext}",
            "Nature/Birds/Kingfishers/photo.ARW",
        ),
        (
            "{camera_type}/{brand}/{model}/{original_stem}.{ext}",
            "Mirrorless/Sony/A7-IV/photo.ARW",
        ),
        (
            "{camera}/{file_format}/{original_stem}.{ext}",
            "Sony-A7-IV/RAW/photo.ARW",
        ),
        (
            "{camera}/{event}/{original_stem}.{ext}",
            "Sony-A7-IV/Holiday/photo.ARW",
        ),
    ] {
        let preview = run(pattern, vec![input.clone()]);
        assert_eq!(preview.blocked, 0, "{pattern}");
        assert_eq!(
            preview.rows[0].target_relative_path.as_deref(),
            Some(expected)
        );
    }
    for (month, quarter) in [
        (1, 1),
        (3, 1),
        (4, 2),
        (6, 2),
        (7, 3),
        (9, 3),
        (10, 4),
        (12, 4),
    ] {
        input.capture = Some(format!("2026-{month:02}-01T00:00:00"));
        assert_eq!(
            run("{quarter}/{original_stem}.{ext}", vec![input.clone()]).rows[0]
                .target_relative_path
                .as_deref(),
            Some(format!("Q{quarter}/photo.ARW").as_str())
        );
    }
}
#[test]
fn missing_metadata_stays_blocked_even_with_undated_fallback_and_injected_fields_are_rejected() {
    let mut input = source("photo.JPG");
    input.capture = None;
    for (pattern, issue) in [
        (
            "{capture:%Y}/{country}/{original_stem}.{ext}",
            OrganizationIssue::MissingLocation,
        ),
        (
            "{tag}/{subject}/{original_stem}.{ext}",
            OrganizationIssue::MissingTag,
        ),
        (
            "{camera_type}/{original_stem}.{ext}",
            OrganizationIssue::MissingCameraMetadata,
        ),
    ] {
        let preview = run(pattern, vec![input.clone()]);
        assert!(preview.rows[0].issues.contains(&issue));
        assert!(preview.rows[0].target_relative_path.is_none());
    }
    for value in ["../escape", "Portugal/Lisbon", "CON", "bad\0name", "name."] {
        input.metadata = Some(OrganizationMetadata {
            country: Some(value.into()),
            ..Default::default()
        });
        assert!(
            run("{country}/{original_stem}.{ext}", vec![input.clone()]).rows[0]
                .issues
                .contains(&OrganizationIssue::InvalidPath)
        );
    }
}
#[test]
fn metadata_changes_bind_new_preview_identity_and_legacy_omissions_remain_identical() {
    let input = source("photo.JPG");
    assert!(
        !serde_json::to_value(&input)
            .unwrap()
            .as_object()
            .unwrap()
            .contains_key("metadata")
    );
    let mut changed = input.clone();
    changed.metadata = Some(OrganizationMetadata {
        country: Some("Portugal".into()),
        ..Default::default()
    });
    let first = run("{country}/{original_stem}.{ext}", vec![changed.clone()]);
    assert_eq!(first.policy, "organization-preview-v2");
    assert_eq!(
        run("{original_stem}.{ext}", vec![input]).policy,
        "organization-preview-v1"
    );
    changed.metadata.as_mut().unwrap().country = Some("Spain".into());
    assert_ne!(
        first.fingerprint,
        run("{country}/{original_stem}.{ext}", vec![changed]).fingerprint
    );
    let sample = TemplateSample {
        relative_path: "photo.JPG".into(),
        capture: None,
        metadata: Some(OrganizationMetadata {
            country: Some("Portugal".into()),
            ..Default::default()
        }),
        sequence: 1,
        expected_target: "Portugal/photo.JPG".into(),
    };
    validate_samples(&template("{country}/{original_stem}.{ext}"), &[sample]).unwrap();
}
