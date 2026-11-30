@claims @flow:coverage
Feature: Coverage pre-check and escalation

  Scenario: Advisor sees a cited coverage pre-check for the clean demo case
    Given I am on the login page
    When I sign in with the demo password
    Then I see the claims desk
    When I open the new claim page
    And I load the demo packet
    Then I land on a claim detail page
    And I eventually see the claim state "Documents pending"
    And I eventually see the client email awaiting approval
    When I approve the client email
    And I simulate the client reply
    Then I eventually see the claim state "Coverage checked"
    And I eventually see the coverage status "Covered"
    And I see the coverage advisor label
    And I see the coverage franquia "€300.00"
    And I see the coverage cites clause "4.2"
    And I open the coverage clause citation for "4.2"
