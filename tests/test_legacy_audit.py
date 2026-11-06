import unittest

from tools.audit_legacy_data import audit


class LegacyAuditTests(unittest.TestCase):
    def test_audit_reports_known_gaps_without_claiming_readiness(self):
        report = audit()
        self.assertEqual(report['countries'], 193)
        self.assertEqual(report['playable_proposed'], 20)
        self.assertEqual(len(report['missing_reference_government']), 173)
        self.assertEqual(set(report['missing_total_gdp']), {'PRK', 'SSD'})
        self.assertEqual(report['estimated_fields_count']['debito_pubblico_pct_pil'], 132)
        self.assertFalse(report['ready_as_scenario_v1'])

    def test_report_is_repeatable(self):
        self.assertEqual(audit(), audit())


if __name__ == '__main__':
    unittest.main()
